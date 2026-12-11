import api from "./api";

export * from "./medicineService";
export * from "./medicineLotService";

// --- PRESCRIPTIONS API ---
export const createPrescription = async (data: any): Promise<any> => {
  return api.post("/api/prescriptions", data);
};

export const getPrescriptions = async (): Promise<any> => {
  return api.get("/api/prescriptions");
};

export const getPrescriptionById = async (id: number): Promise<any> => {
  return api.get(`/api/prescriptions/${id}`);
};

export const getPrescriptionByMedicalRecordId = async (medicalRecordId: number): Promise<any> => {
  return api.get(`/api/prescriptions/medical-record/${medicalRecordId}`);
};

export const updatePrescription = async (id: number, data: any): Promise<any> => {
  return api.put(`/api/prescriptions/${id}`, data);
};

export const deactivatePrescription = async (id: number): Promise<any> => {
  return api.delete(`/api/prescriptions/${id}`);
};

export const dispensePrescription = async (id: number): Promise<any> => {
  return api.post(`/api/prescriptions/${id}/dispense`);
};

export const recordPrescriptionCashPayment = async (prescriptionId: number): Promise<any> => {
  return api.post(`/api/payment-records/prescriptions/${prescriptionId}/cash`);
};
