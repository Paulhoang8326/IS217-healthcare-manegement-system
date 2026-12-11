import api from "./api";

export const getMedicines = async (): Promise<any> => {
  return api.get("/api/medicines");
};

export const getMedicineById = async (id: number): Promise<any> => {
  return api.get(`/api/medicines/${id}`);
};

export const createMedicine = async (data: any): Promise<any> => {
  return api.post("/api/medicines", data);
};

export const updateMedicine = async (id: number, data: any): Promise<any> => {
  return api.put(`/api/medicines/${id}`, data);
};

export const deactivateMedicine = async (id: number): Promise<any> => {
  return api.delete(`/api/medicines/${id}`);
};
