import api from "./api";

export const getMedicineLots = async (medicineId?: number): Promise<any> => {
  return api.get("/api/medicine-lots", {
    params: medicineId ? { medicineId } : {}
  });
};

export const getMedicineLotById = async (id: number): Promise<any> => {
  return api.get(`/api/medicine-lots/${id}`);
};

export const createMedicineLot = async (data: any): Promise<any> => {
  return api.post("/api/medicine-lots", data);
};

export const updateMedicineLot = async (id: number, data: any): Promise<any> => {
  return api.put(`/api/medicine-lots/${id}`, data);
};

export const deactivateMedicineLot = async (id: number): Promise<any> => {
  return api.delete(`/api/medicine-lots/${id}`);
};
