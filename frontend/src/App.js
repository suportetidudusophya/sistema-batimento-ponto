import React, { useState, useRef, useCallback, useEffect } from 'react';
import Webcam from 'react-webcam';
import axios from 'axios';
import './App.css';

const BACKEND_URL = process.env.REACT_APP_BACKEND_URL;

function App() {
  const [activeTab, setActiveTab] = useState('ponto');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [employees, setEmployees] = useState([]);
  const [recentAttendance, setRecentAttendance] = useState([]);
  
  // Registration form state
  const [registrationForm, setRegistrationForm] = useState({
    name: '',
    employee_id: '',
    position: ''
  });
  
  // Webcam refs
  const attendanceWebcamRef = useRef(null);
  const registrationWebcamRef = useRef(null);
  
  // Report state
  const [reportMonth, setReportMonth] = useState(new Date().getMonth() + 1);
  const [reportYear, setReportYear] = useState(new Date().getFullYear());
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('');

  useEffect(() => {
    fetchEmployees();
    fetchRecentAttendance();
  }, []);

  const fetchEmployees = async () => {
    try {
      const response = await axios.get(`${BACKEND_URL}/api/employees`);
      setEmployees(response.data);
    } catch (error) {
      console.error('Erro ao carregar funcionários:', error);
    }
  };

  const fetchRecentAttendance = async () => {
    try {
      const response = await axios.get(`${BACKEND_URL}/api/attendance/recent`);
      setRecentAttendance(response.data);
    } catch (error) {
      console.error('Erro ao carregar registros:', error);
    }
  };

  const captureAttendance = useCallback(async (type) => {
    if (!attendanceWebcamRef.current) {
      setMessage('Erro: Câmera não disponível');
      return;
    }

    const imageSrc = attendanceWebcamRef.current.getScreenshot();
    if (!imageSrc) {
      setMessage('Erro: Não foi possível capturar a imagem');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('image', imageSrc);
      formData.append('attendance_type', type);

      const response = await axios.post(`${BACKEND_URL}/api/attendance/recognize`, formData);
      
      const attendanceType = type === 'entrada' ? 'ENTRADA' : 'SAÍDA';
      setMessage(`✅ ${attendanceType} registrada para ${response.data.employee.name} - Confiança: ${(response.data.confidence * 100).toFixed(1)}%`);
      
      fetchRecentAttendance();
    } catch (error) {
      setMessage(`❌ Erro: ${error.response?.data?.detail || 'Funcionário não reconhecido'}`);
    } finally {
      setLoading(false);
    }
  }, []);

  const registerEmployee = async () => {
    if (!registrationForm.name || !registrationForm.employee_id || !registrationForm.position) {
      setMessage('❌ Preencha todos os campos');
      return;
    }

    if (!registrationWebcamRef.current) {
      setMessage('❌ Câmera não disponível');
      return;
    }

    const imageSrc = registrationWebcamRef.current.getScreenshot();
    if (!imageSrc) {
      setMessage('❌ Capture uma foto primeiro');
      return;
    }

    setLoading(true);
    try {
      const formData = new FormData();
      formData.append('name', registrationForm.name);
      formData.append('employee_id', registrationForm.employee_id);
      formData.append('position', registrationForm.position);
      formData.append('image', imageSrc);

      await axios.post(`${BACKEND_URL}/api/employees/register`, formData);
      
      setMessage('✅ Funcionário cadastrado com sucesso!');
      setRegistrationForm({ name: '', employee_id: '', position: '' });
      fetchEmployees();
    } catch (error) {
      setMessage(`❌ Erro: ${error.response?.data?.detail || 'Erro ao cadastrar funcionário'}`);
    } finally {
      setLoading(false);
    }
  };

  const generateReport = async () => {
    setLoading(true);
    try {
      const response = await axios.post(`${BACKEND_URL}/api/reports/monthly`, {
        month: reportMonth,
        year: reportYear,
        employee_id: selectedEmployeeId || null
      }, {
        responseType: 'blob'
      });

      const blob = new Blob([response.data], { type: 'application/pdf' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `relatorio_${reportMonth}_${reportYear}.pdf`;
      link.click();
      window.URL.revokeObjectURL(url);
      
      setMessage('✅ Relatório gerado com sucesso!');
    } catch (error) {
      setMessage(`❌ Erro ao gerar relatório: ${error.response?.data?.detail || 'Erro desconhecido'}`);
    } finally {
      setLoading(false);
    }
  };

  const formatDateTime = (dateString) => {
    const date = new Date(dateString);
    return date.toLocaleString('pt-BR');
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-900 via-gray-800 to-black">
      {/* Header */}
      <header className="bg-black shadow-lg border-b border-yellow-500">
        <div className="max-w-7xl mx-auto px-4 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 bg-gradient-to-r from-yellow-400 to-yellow-600 rounded-lg flex items-center justify-center">
                <svg className="w-8 h-8 text-black" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M12 2L2 7V10C2 16 6 20.1 12 22C18 20.1 22 16 22 10V7L12 2M11 7H13V9H11V7M11 11H13V17H11V11Z" />
                </svg>
              </div>
              <div>
                <h1 className="text-2xl font-bold text-yellow-400">TE AMO VANDERLAU MELHOR PATRÃO DO MUNDO</h1>
                <p className="text-gray-300 text-sm">Sistema de Controle de Ponto</p>
              </div>
            </div>
          </div>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="bg-gray-800 border-b border-gray-700">
        <div className="max-w-7xl mx-auto px-4">
          <div className="flex space-x-8">
            <button
              onClick={() => setActiveTab('ponto')}
              className={`py-4 px-6 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'ponto'
                  ? 'border-green-500 text-green-400'
                  : 'border-transparent text-gray-300 hover:text-green-400'
              }`}
            >
              🟢 PONTO
            </button>
            <button
              onClick={() => setActiveTab('cadastro')}
              className={`py-4 px-6 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'cadastro'
                  ? 'border-blue-500 text-blue-400'
                  : 'border-transparent text-gray-300 hover:text-blue-400'
              }`}
            >
              🔵 CADASTRO
            </button>
            <button
              onClick={() => setActiveTab('relatorios')}
              className={`py-4 px-6 text-sm font-medium border-b-2 transition-colors ${
                activeTab === 'relatorios'
                  ? 'border-yellow-500 text-yellow-400'
                  : 'border-transparent text-gray-300 hover:text-yellow-400'
              }`}
            >
              🟡 RELATÓRIOS
            </button>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-8">
        {/* Message Display */}
        {message && (
          <div className="mb-6 p-4 rounded-lg bg-gray-800 border border-gray-600">
            <p className="text-white text-center">{message}</p>
          </div>
        )}

        {/* Ponto Tab */}
        {activeTab === 'ponto' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-gray-800 rounded-xl shadow-xl p-6 border border-gray-600">
              <h2 className="text-2xl font-bold text-white mb-6 text-center">
                Registrar Ponto
              </h2>
              
              <div className="mb-6">
                <Webcam
                  ref={attendanceWebcamRef}
                  screenshotFormat="image/jpeg"
                  width="100%"
                  className="rounded-lg border border-gray-600"
                />
              </div>

              <div className="flex space-x-4">
                <button
                  onClick={() => captureAttendance('entrada')}
                  disabled={loading}
                  className="flex-1 bg-green-600 hover:bg-green-700 text-white font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Processando...' : '🟢 ENTRADA'}
                </button>
                
                <button
                  onClick={() => captureAttendance('saida')}
                  disabled={loading}
                  className="flex-1 bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Processando...' : '🔵 SAÍDA'}
                </button>
              </div>
            </div>

            <div className="bg-gray-800 rounded-xl shadow-xl p-6 border border-gray-600">
              <h3 className="text-xl font-bold text-white mb-4">Registros Recentes</h3>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {recentAttendance.map((record, index) => (
                  <div key={index} className="bg-gray-700 p-3 rounded-lg border border-gray-600">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-white font-semibold">{record.employee_name}</p>
                        <p className="text-gray-300 text-sm">ID: {record.employee_id}</p>
                      </div>
                      <div className="text-right">
                        <span className={`px-2 py-1 rounded text-xs font-bold ${
                          record.type === 'entrada' 
                            ? 'bg-green-600 text-white' 
                            : 'bg-blue-600 text-white'
                        }`}>
                          {record.type.toUpperCase()}
                        </span>
                        <p className="text-gray-300 text-xs mt-1">
                          {formatDateTime(record.timestamp)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Cadastro Tab */}
        {activeTab === 'cadastro' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div className="bg-gray-800 rounded-xl shadow-xl p-6 border border-gray-600">
              <h2 className="text-2xl font-bold text-white mb-6 text-center">
                Cadastrar Funcionário
              </h2>
              
              <div className="space-y-4 mb-6">
                <input
                  type="text"
                  placeholder="Nome completo"
                  value={registrationForm.name}
                  onChange={(e) => setRegistrationForm({...registrationForm, name: e.target.value})}
                  className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-blue-500 focus:outline-none"
                />
                
                <input
                  type="text"
                  placeholder="ID do funcionário"
                  value={registrationForm.employee_id}
                  onChange={(e) => setRegistrationForm({...registrationForm, employee_id: e.target.value})}
                  className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-blue-500 focus:outline-none"
                />
                
                <input
                  type="text"
                  placeholder="Cargo"
                  value={registrationForm.position}
                  onChange={(e) => setRegistrationForm({...registrationForm, position: e.target.value})}
                  className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div className="mb-6">
                <Webcam
                  ref={registrationWebcamRef}
                  screenshotFormat="image/jpeg"
                  width="100%"
                  className="rounded-lg border border-gray-600"
                />
              </div>

              <button
                onClick={registerEmployee}
                disabled={loading}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50"
              >
                {loading ? 'Cadastrando...' : '🔵 CADASTRAR FUNCIONÁRIO'}
              </button>
            </div>

            <div className="bg-gray-800 rounded-xl shadow-xl p-6 border border-gray-600">
              <h3 className="text-xl font-bold text-white mb-4">Funcionários Cadastrados</h3>
              <div className="space-y-3 max-h-96 overflow-y-auto">
                {employees.map((employee, index) => (
                  <div key={index} className="bg-gray-700 p-4 rounded-lg border border-gray-600">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-white font-semibold">{employee.name}</p>
                        <p className="text-gray-300 text-sm">ID: {employee.employee_id}</p>
                        <p className="text-gray-300 text-sm">Cargo: {employee.position}</p>
                      </div>
                      <div className="text-green-400">
                        ✅ Ativo
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Relatórios Tab */}
        {activeTab === 'relatorios' && (
          <div className="max-w-2xl mx-auto">
            <div className="bg-gray-800 rounded-xl shadow-xl p-8 border border-gray-600">
              <h2 className="text-2xl font-bold text-white mb-8 text-center">
                🟡 Gerar Relatórios
              </h2>
              
              <div className="space-y-6">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-gray-300 text-sm font-bold mb-2">
                      Mês
                    </label>
                    <select
                      value={reportMonth}
                      onChange={(e) => setReportMonth(parseInt(e.target.value))}
                      className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-yellow-500 focus:outline-none"
                    >
                      {Array.from({length: 12}, (_, i) => (
                        <option key={i + 1} value={i + 1}>
                          {new Date(2024, i).toLocaleString('pt-BR', { month: 'long' })}
                        </option>
                      ))}
                    </select>
                  </div>
                  
                  <div>
                    <label className="block text-gray-300 text-sm font-bold mb-2">
                      Ano
                    </label>
                    <select
                      value={reportYear}
                      onChange={(e) => setReportYear(parseInt(e.target.value))}
                      className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-yellow-500 focus:outline-none"
                    >
                      {Array.from({length: 5}, (_, i) => (
                        <option key={2020 + i} value={2020 + i}>
                          {2020 + i}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-gray-300 text-sm font-bold mb-2">
                    Funcionário (opcional)
                  </label>
                  <select
                    value={selectedEmployeeId}
                    onChange={(e) => setSelectedEmployeeId(e.target.value)}
                    className="w-full px-4 py-3 bg-gray-700 text-white rounded-lg border border-gray-600 focus:border-yellow-500 focus:outline-none"
                  >
                    <option value="">Todos os funcionários</option>
                    {employees.map((employee) => (
                      <option key={employee.employee_id} value={employee.employee_id}>
                        {employee.name} - {employee.employee_id}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  onClick={generateReport}
                  disabled={loading}
                  className="w-full bg-yellow-600 hover:bg-yellow-700 text-black font-bold py-4 px-6 rounded-lg transition-colors disabled:opacity-50"
                >
                  {loading ? 'Gerando Relatório...' : '🟡 GERAR RELATÓRIO PDF'}
                </button>
              </div>

              <div className="mt-8 p-4 bg-gray-700 rounded-lg border border-gray-600">
                <h4 className="text-white font-bold mb-2">Informações do Relatório:</h4>
                <ul className="text-gray-300 text-sm space-y-1">
                  <li>• Nome do funcionário e total de horas</li>
                  <li>• Horários de entrada e saída</li>
                  <li>• Resumos diários e mensais</li>
                  <li>• Relatório em formato PDF</li>
                </ul>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
