import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import ResetPasswordPage from './pages/ResetPasswordPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import StaffListPage from './pages/admin/StaffListPage';
import StaffPermissionsPage from './pages/admin/StaffPermissionsPage';
import DoctorSchedulePage from './pages/DoctorSchedulePage';
import RevenueReportsPage from './pages/accountant/RevenueReportsPage';
import PatientReceptionPage from './pages/receptionist/PatientReceptionPage';
import AppointmentBookingPage from './pages/AppointmentBookingPage';
import LabTestRequestsPage from './pages/technician/LabTestRequestsPage';
import LabResultEntryPage from './pages/technician/LabResultEntryPage';
import PharmacyInventoryPage from './pages/pharmacist/PharmacyInventoryPage';
import PrescriptionDispensingPage from './pages/pharmacist/PrescriptionDispensingPage';
import MedicineImportHistoryPage from './pages/pharmacist/MedicineImportHistoryPage';
import InpatientBedMapPage from './pages/InpatientBedMapPage';
import RoomManagementPage from './pages/RoomManagementPage';
import HospitalFeeCollectionPage from './pages/accountant/HospitalFeeCollectionPage';
import UnauthorizedPage from './pages/UnauthorizedPage';
import DoctorSchedulePagePersonal from './pages/doctor/DoctorSchedulePage';
import AppointmentSelectionPage from './pages/doctor/AppointmentSelectionPage';
import ExaminationPage from './pages/doctor/ExaminationPage';
import ExaminationStatusPage from './pages/doctor/ExaminationStatusPage';
import PrescriptionPage from './pages/doctor/PrescriptionPage';
import InpatientAdmissionPage from './pages/doctor/InpatientAdmissionPage';
import ProfilePage from './pages/ProfilePage';
import MyMedicalRecordsPage from './pages/patient/MyMedicalRecordsPage';
import PaymentPage from './pages/patient/PaymentPage';
import MyAppointmentsPage from './pages/patient/MyAppointmentsPage';
import MyPaymentsPage from './pages/patient/MyPaymentsPage';
import MedicalRecordPaymentPage from './pages/patient/MedicalRecordPaymentPage';
import MyLabTestsPage from './pages/patient/MyLabTestsPage';
import MyPrescriptionsPage from './pages/patient/MyPrescriptionsPage';
import MainLayout from './components/common/MainLayout';

// Old demo routes, kept so existing links land on the real page for the role.
const RoleRedirect = ({ targets }: { targets: Record<string, string> }) => (
  <Navigate to={targets[localStorage.getItem('role') ?? ''] ?? '/unauthorized'} replace />
);
import ProtectedRoute from './components/common/ProtectedRoute';
import { NotificationProvider } from './components/common/NotificationContext';
import { Toaster } from 'react-hot-toast';

// We will create these pages next
import MedicalServiceRequestsPage from './pages/technician/MedicalServiceRequestsPage';
import MedicalServiceResultEntryPage from './pages/technician/MedicalServiceResultEntryPage';
import PriceManagementPage from './pages/technician/PriceManagementPage';
import MedicalRecordBillingPage from './pages/receptionist/MedicalRecordBillingPage';

function App() {
  return (
    <Router>
      <NotificationProvider>
        <Toaster position="top-right" />
        <Routes>
        {/* Public Routes - No authentication required */}
        <Route index element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/reset-password" element={<ResetPasswordPage />} />
        <Route path="/unauthorized" element={<UnauthorizedPage />} />
        
        {/* Protected Routes - Authentication and Layout required */}
        <Route element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }>
          <Route path="/dashboard" element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <AdminDashboardPage />
            </ProtectedRoute>
          } />
          <Route path="/staff" element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <StaffListPage />
            </ProtectedRoute>
          } />
          <Route path="/permissions" element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <StaffPermissionsPage />
            </ProtectedRoute>
          } />
          <Route path="/schedule" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'RECEPTIONIST', 'DOCTOR']}>
              <DoctorSchedulePage />
            </ProtectedRoute>
          } />
          <Route path="/reports" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'ACCOUNTANT']}>
              <RevenueReportsPage />
            </ProtectedRoute>
          } />
          <Route path="/patients" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'RECEPTIONIST']}>
              <PatientReceptionPage />
            </ProtectedRoute>
          } />
          <Route path="/mr-billing" element={
            <ProtectedRoute allowedRoles={['RECEPTIONIST', 'ADMIN']}>
              <MedicalRecordBillingPage />
            </ProtectedRoute>
          } />
          <Route path="/daily-patients" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'RECEPTIONIST', 'DOCTOR']}>
              <RoleRedirect targets={{ DOCTOR: '/doctor/appointments', RECEPTIONIST: '/patients', ADMIN: '/patients' }} />
            </ProtectedRoute>
          } />
          <Route path="/examination" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <Navigate to="/doctor/appointments" replace />
            </ProtectedRoute>
          } />
          {/* New Doctor Routes */}
          <Route path="/doctor/schedule" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <DoctorSchedulePagePersonal />
            </ProtectedRoute>
          } />
          <Route path="/doctor/appointments" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <AppointmentSelectionPage />
            </ProtectedRoute>
          } />
          <Route path="/doctor/examination" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <ExaminationPage />
            </ProtectedRoute>
          } />
          <Route path="/doctor/status" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <ExaminationStatusPage />
            </ProtectedRoute>
          } />
          <Route path="/doctor/prescription" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <PrescriptionPage />
            </ProtectedRoute>
          } />
          <Route path="/doctor/admission" element={
            <ProtectedRoute allowedRoles={['DOCTOR']}>
              <InpatientAdmissionPage />
            </ProtectedRoute>
          } />
          <Route path="/medical-history" element={
            <ProtectedRoute allowedRoles={['DOCTOR', 'RECEPTIONIST', 'ADMIN']}>
              <RoleRedirect targets={{ DOCTOR: '/doctor/status', RECEPTIONIST: '/patients', ADMIN: '/patients' }} />
            </ProtectedRoute>
          } />
          <Route path="/appointments" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'RECEPTIONIST', 'PATIENT']}>
              <AppointmentBookingPage />
            </ProtectedRoute>
          } />
          <Route path="/lab-tests" element={
            <ProtectedRoute allowedRoles={['TECHNICIAN', 'DOCTOR', 'ADMIN']}>
              <LabTestRequestsPage />
            </ProtectedRoute>
          } />
          <Route path="/lab-results-entry" element={
            <ProtectedRoute allowedRoles={['TECHNICIAN', 'DOCTOR', 'ADMIN']}>
              <LabResultEntryPage />
            </ProtectedRoute>
          } />
          <Route path="/medical-services" element={
            <ProtectedRoute allowedRoles={['TECHNICIAN', 'DOCTOR', 'ADMIN']}>
              <MedicalServiceRequestsPage />
            </ProtectedRoute>
          } />
          <Route path="/medical-service-results-entry" element={
            <ProtectedRoute allowedRoles={['TECHNICIAN', 'DOCTOR', 'ADMIN']}>
              <MedicalServiceResultEntryPage />
            </ProtectedRoute>
          } />
          <Route path="/price-management" element={
            <ProtectedRoute allowedRoles={['ADMIN']}>
              <PriceManagementPage />
            </ProtectedRoute>
          } />
          <Route path="/pharmacy-inventory" element={
            <ProtectedRoute allowedRoles={['PHARMACIST', 'ADMIN']}>
              <PharmacyInventoryPage />
            </ProtectedRoute>
          } />
          <Route path="/dispensing" element={
            <ProtectedRoute allowedRoles={['PHARMACIST']}>
              <PrescriptionDispensingPage />
            </ProtectedRoute>
          } />
          <Route path="/import-history" element={
            <ProtectedRoute allowedRoles={['PHARMACIST', 'ADMIN']}>
              <MedicineImportHistoryPage />
            </ProtectedRoute>
          } />
          <Route path="/bed-map" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'DOCTOR']}>
              <InpatientBedMapPage />
            </ProtectedRoute>
          } />
          <Route path="/rooms" element={
            <ProtectedRoute allowedRoles={['ADMIN', 'RECEPTIONIST', 'DOCTOR']}>
              <RoomManagementPage />
            </ProtectedRoute>
          } />
          <Route path="/billing" element={
            <ProtectedRoute allowedRoles={['ACCOUNTANT', 'ADMIN']}>
              <HospitalFeeCollectionPage />
            </ProtectedRoute>
          } />
          
          {/* Patient Routes */}
          <Route path="/patient/medical-records" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MyMedicalRecordsPage />
            </ProtectedRoute>
          } />
          
          <Route path="/patient/payments" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MyPaymentsPage />
            </ProtectedRoute>
          } />
          
          <Route path="/patient/payment/:appointmentId" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <PaymentPage />
            </ProtectedRoute>
          } />

          <Route path="/patient/payment/record/:medicalRecordId" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MedicalRecordPaymentPage />
            </ProtectedRoute>
          } />
          
          <Route path="/patient/appointments" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MyAppointmentsPage />
            </ProtectedRoute>
          } />
          
          <Route path="/patient/lab-tests" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MyLabTestsPage />
            </ProtectedRoute>
          } />
          
          <Route path="/patient/prescriptions" element={
            <ProtectedRoute allowedRoles={['PATIENT']}>
              <MyPrescriptionsPage />
            </ProtectedRoute>
          } />

          <Route path="/profile" element={<ProfilePage />} />
        </Route>
      </Routes>
      </NotificationProvider>
    </Router>
  );
}

export default App;
