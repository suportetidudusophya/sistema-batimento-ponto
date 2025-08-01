from fastapi import FastAPI, HTTPException, UploadFile, File, Form
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pymongo import MongoClient
from pydantic import BaseModel
from typing import List, Optional
import cv2
import numpy as np
import base64
import io
from PIL import Image
import os
import glob
from datetime import datetime, timedelta
import uuid
from reportlab.lib.pagesizes import letter, A4
from reportlab.pdfgen import canvas
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from reportlab.lib import colors
from reportlab.lib.units import inch
import json
from dateutil import parser
import calendar

app = FastAPI()

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# MongoDB connection
MONGO_URL = os.environ.get("MONGO_URL", "mongodb://localhost:27017")
DB_NAME = os.environ.get("DB_NAME", "attendance_system")

client = MongoClient(MONGO_URL)
db = client[DB_NAME]

# Collections
employees_collection = db.employees
attendance_collection = db.attendance

# Pydantic models
class Employee(BaseModel):
    name: str
    employee_id: str
    position: str
    face_encoding: Optional[List[float]] = None

class AttendanceRecord(BaseModel):
    employee_id: str
    employee_name: str
    timestamp: datetime
    type: str  # "entrada" or "saida"
    confidence: float

class ReportRequest(BaseModel):
    month: int
    year: int
    employee_id: Optional[str] = None

# Função para encontrar haarcascade com múltiplas tentativas
def get_cascade_path():
    import cv2
    import os
    
    # Tentar caminho padrão
    try:
        path1 = cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'
        if os.path.exists(path1):
            return path1
    except:
        pass
    
    # Tentar caminho alternativo baseado no cv2
    try:
        cv2_path = os.path.dirname(cv2.__file__)
        path2 = os.path.join(cv2_path, 'data', 'haarcascade_frontalface_default.xml')
        if os.path.exists(path2):
            return path2
    except:
        pass
    
    # Buscar em possíveis localizações do sistema
    try:
        possible_paths = [
            'C:/Python*/Lib/site-packages/cv2/data/haarcascade_frontalface_default.xml',
            'C:/Users/*/AppData/Local/Programs/Python/*/Lib/site-packages/cv2/data/haarcascade_frontalface_default.xml',
            'C:/Users/*/AppData/Roaming/Python/*/site-packages/cv2/data/haarcascade_frontalface_default.xml'
        ]
        
        for pattern in possible_paths:
            matches = glob.glob(pattern)
            if matches:
                return matches[0]
    except:
        pass
    
    # Último recurso - retornar o padrão
    return cv2.data.haarcascades + 'haarcascade_frontalface_default.xml'

# OpenCV face recognition setup com tratamento de erro
try:
    cascade_path = get_cascade_path()
    face_cascade = cv2.CascadeClassifier(cascade_path)
    if face_cascade.empty():
        print(f"AVISO: Não foi possível carregar haarcascade de {cascade_path}")
        print("Tentando baixar automaticamente...")
        # Criar o arquivo se não existir
        import urllib.request
        url = "https://raw.githubusercontent.com/opencv/opencv/master/data/haarcascades/haarcascade_frontalface_default.xml"
        cascade_path = "haarcascade_frontalface_default.xml"
        urllib.request.urlretrieve(url, cascade_path)
        face_cascade = cv2.CascadeClassifier(cascade_path)
    print(f"✅ Haarcascade carregado com sucesso de: {cascade_path}")
except Exception as e:
    print(f"❌ Erro ao carregar haarcascade: {e}")
    # Criar um classificador vazio como fallback
    face_cascade = cv2.CascadeClassifier()

def encode_face(image_data):
    """Convert image to face encoding using OpenCV"""
    try:
        # Decode base64 image
        image_bytes = base64.b64decode(image_data.split(',')[1])
        image = Image.open(io.BytesIO(image_bytes))
        image_array = np.array(image)
        
        # Convert to grayscale
        gray = cv2.cvtColor(image_array, cv2.COLOR_RGB2GRAY)
        
        # Detect faces
        faces = face_cascade.detectMultiScale(gray, 1.1, 5, minSize=(30, 30))
        
        if len(faces) == 0:
            return None
        
        # Get the largest face
        largest_face = max(faces, key=lambda x: x[2] * x[3])
        x, y, w, h = largest_face
        
        # Extract face region
        face_region = gray[y:y+h, x:x+w]
        
        # Resize to standard size
        face_resized = cv2.resize(face_region, (100, 100))
        
        # Convert to feature vector
        face_encoding = face_resized.flatten().astype(float)
        
        return face_encoding.tolist()
    except Exception as e:
        print(f"Error encoding face: {e}")
        return None

def compare_faces(known_encoding, unknown_encoding, tolerance=0.4):
    """Compare two face encodings"""
    try:
        known = np.array(known_encoding)
        unknown = np.array(unknown_encoding)
        
        # Calculate Euclidean distance
        distance = np.linalg.norm(known - unknown)
        
        # Normalize distance
        normalized_distance = distance / (100 * 100)  # Since we use 100x100 images
        
        # Check if it's a match
        is_match = normalized_distance < tolerance
        confidence = max(0, 1 - normalized_distance)
        
        return is_match, confidence
    except Exception as e:
        print(f"Error comparing faces: {e}")
        return False, 0

@app.get("/api/")
async def root():
    return {"message": "Sistema de Ponto Japão Informática"}

@app.post("/api/employees/register")
async def register_employee(
    name: str = Form(...),
    employee_id: str = Form(...),
    position: str = Form(...),
    image: str = Form(...)
):
    """Register a new employee with face encoding"""
    try:
        # Check if employee already exists
        existing = employees_collection.find_one({"employee_id": employee_id})
        if existing:
            raise HTTPException(status_code=400, detail="Funcionário já cadastrado")
        
        # Generate face encoding
        face_encoding = encode_face(image)
        if not face_encoding:
            raise HTTPException(status_code=400, detail="Não foi possível detectar face na imagem")
        
        # Save employee
        employee_data = {
            "name": name,
            "employee_id": employee_id,
            "position": position,
            "face_encoding": face_encoding,
            "registered_at": datetime.now(),
            "active": True
        }
        
        result = employees_collection.insert_one(employee_data)
        
        return {"message": "Funcionário cadastrado com sucesso", "id": str(result.inserted_id)}
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao cadastrar funcionário: {str(e)}")

@app.get("/api/employees")
async def list_employees():
    """List all employees"""
    try:
        employees = list(employees_collection.find(
            {"active": True}, 
            {"face_encoding": 0}  # Don't return face encodings
        ))
        
        for emp in employees:
            emp["_id"] = str(emp["_id"])
            
        return employees
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao listar funcionários: {str(e)}")

@app.post("/api/attendance/recognize")
async def recognize_and_record_attendance(
    image: str = Form(...),
    attendance_type: str = Form(...)
):
    """Recognize face and record attendance"""
    try:
        # Generate face encoding for the image
        unknown_encoding = encode_face(image)
        if not unknown_encoding:
            raise HTTPException(status_code=400, detail="Não foi possível detectar face na imagem")
        
        # Get all employees
        employees = list(employees_collection.find({"active": True}))
        
        best_match = None
        best_confidence = 0
        
        # Compare with all registered faces
        for emp in employees:
            if "face_encoding" in emp:
                is_match, confidence = compare_faces(emp["face_encoding"], unknown_encoding)
                
                if is_match and confidence > best_confidence:
                    best_match = emp
                    best_confidence = confidence
        
        if not best_match or best_confidence < 0.7:
            raise HTTPException(status_code=404, detail="Funcionário não reconhecido")
        
        # Record attendance
        attendance_data = {
            "employee_id": best_match["employee_id"],
            "employee_name": best_match["name"],
            "timestamp": datetime.now(),
            "type": attendance_type,
            "confidence": best_confidence
        }
        
        attendance_collection.insert_one(attendance_data)
        
        return {
            "message": f"Ponto registrado com sucesso",
            "employee": {
                "name": best_match["name"],
                "employee_id": best_match["employee_id"],
                "position": best_match["position"]
            },
            "type": attendance_type,
            "confidence": best_confidence,
            "timestamp": attendance_data["timestamp"]
        }
    
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=f"Erro ao processar reconhecimento: {str(e)}")

@app.get("/api/attendance/recent")
async def get_recent_attendance():
    """Get recent attendance records"""
    try:
        records = list(attendance_collection.find().sort("timestamp", -1).limit(50))
        
        for record in records:
            record["_id"] = str(record["_id"])
            
        return records
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao buscar registros: {str(e)}")

@app.post("/api/reports/monthly")
async def generate_monthly_report(report_request: ReportRequest):
    """Generate monthly attendance report"""
    try:
        # Calculate date range
        start_date = datetime(report_request.year, report_request.month, 1)
        if report_request.month == 12:
            end_date = datetime(report_request.year + 1, 1, 1)
        else:
            end_date = datetime(report_request.year, report_request.month + 1, 1)
        
        # Build query
        query = {
            "timestamp": {"$gte": start_date, "$lt": end_date}
        }
        
        if report_request.employee_id:
            query["employee_id"] = report_request.employee_id
        
        # Get attendance records
        records = list(attendance_collection.find(query).sort("timestamp", 1))
        
        # Create PDF
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(buffer, pagesize=A4)
        styles = getSampleStyleSheet()
        story = []
        
        # Title
        month_name = calendar.month_name[report_request.month]
        title = f"Relatório de Ponto - {month_name} {report_request.year}"
        story.append(Paragraph(title, styles['Title']))
        story.append(Spacer(1, 20))
        
        # Company header
        story.append(Paragraph("Japão Informática", styles['Heading2']))
        story.append(Spacer(1, 10))
        
        if records:
            # Group records by employee
            employee_data = {}
            for record in records:
                emp_id = record["employee_id"]
                if emp_id not in employee_data:
                    employee_data[emp_id] = {
                        "name": record["employee_name"],
                        "records": [],
                        "total_hours": 0
                    }
                employee_data[emp_id]["records"].append(record)
            
            # Calculate hours and create report for each employee
            for emp_id, data in employee_data.items():
                story.append(Paragraph(f"Funcionário: {data['name']} (ID: {emp_id})", styles['Heading3']))
                
                # Create table with attendance records
                table_data = [["Data", "Entrada", "Saída", "Horas Trabalhadas"]]
                
                # Group records by date
                daily_records = {}
                for record in data["records"]:
                    date_str = record["timestamp"].strftime("%d/%m/%Y")
                    if date_str not in daily_records:
                        daily_records[date_str] = {"entrada": None, "saida": None}
                    
                    if record["type"] == "entrada":
                        daily_records[date_str]["entrada"] = record["timestamp"].strftime("%H:%M")
                    else:
                        daily_records[date_str]["saida"] = record["timestamp"].strftime("%H:%M")
                
                total_hours = 0
                for date_str, day_records in daily_records.items():
                    entrada = day_records["entrada"] or "-"
                    saida = day_records["saida"] or "-"
                    
                    hours_worked = "-"
                    if entrada != "-" and saida != "-":
                        try:
                            entrada_time = datetime.strptime(entrada, "%H:%M")
                            saida_time = datetime.strptime(saida, "%H:%M")
                            if saida_time > entrada_time:
                                diff = saida_time - entrada_time
                                hours = diff.total_seconds() / 3600
                                hours_worked = f"{hours:.1f}h"
                                total_hours += hours
                        except:
                            pass
                    
                    table_data.append([date_str, entrada, saida, hours_worked])
                
                # Add total row
                table_data.append(["TOTAL", "", "", f"{total_hours:.1f}h"])
                
                # Create table
                table = Table(table_data)
                table.setStyle(TableStyle([
                    ('BACKGROUND', (0, 0), (-1, 0), colors.grey),
                    ('TEXTCOLOR', (0, 0), (-1, 0), colors.whitesmoke),
                    ('ALIGN', (0, 0), (-1, -1), 'CENTER'),
                    ('FONTNAME', (0, 0), (-1, 0), 'Helvetica-Bold'),
                    ('FONTSIZE', (0, 0), (-1, 0), 12),
                    ('BOTTOMPADDING', (0, 0), (-1, 0), 12),
                    ('BACKGROUND', (0, -1), (-1, -1), colors.lightgrey),
                    ('FONTNAME', (0, -1), (-1, -1), 'Helvetica-Bold'),
                    ('GRID', (0, 0), (-1, -1), 1, colors.black)
                ]))
                
                story.append(table)
                story.append(Spacer(1, 20))
        else:
            story.append(Paragraph("Nenhum registro encontrado para o período selecionado.", styles['Normal']))
        
        # Build PDF
        doc.build(story)
        buffer.seek(0)
        
        return Response(
            content=buffer.getvalue(),
            media_type="application/pdf",
            headers={"Content-Disposition": f"attachment; filename=relatorio_{report_request.month}_{report_request.year}.pdf"}
        )
    
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Erro ao gerar relatório: {str(e)}")

@app.delete("/api/employees/{employee_id}")
async def delete_employee(employee_id: str):
    """Delete an employee"""
    try:
        result = employees_collection.update_one(
            {"employee_id": employee_id}, 
            {"$set": {"active": False}}
        )
        
        if result.matched_count == 0:
            raise HTTPException(status_code=404, detail="Funcionário não encontrado")
        
        return {"message": "Funcionário removido com sucesso"}
    
    except Exception as e:
        if isinstance(e, HTTPException):
            raise e
        raise HTTPException(status_code=500, detail=f"Erro ao remover funcionário: {str(e)}")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001)
