import { createContext, useContext, useState, useCallback, type ReactNode } from 'react';

export interface AlertData {
  incidentId: number;
  incidentType: string;
  confidence: number;
  severity: string;
  cameraName: string;
  evidenceUrl: string | null;
  detectedAt: string;
}

interface AlertContextValue {
  alert: AlertData | null;
  pushAlert: (data: AlertData) => void;
  dismissAlert: () => void;
}

const AlertContext = createContext<AlertContextValue | null>(null);

export function AlertProvider({ children }: { children: ReactNode }) {
  const [alert, setAlert] = useState<AlertData | null>(null);

  const pushAlert = useCallback((data: AlertData) => {
    console.log('[Alert] New incident alert:', data);
    setAlert(data);
  }, []);

  const dismissAlert = useCallback(() => {
    setAlert(null);
  }, []);

  return (
    <AlertContext.Provider value={{ alert, pushAlert, dismissAlert }}>
      {children}
    </AlertContext.Provider>
  );
}

export function useAlert() {
  const ctx = useContext(AlertContext);
  if (!ctx) throw new Error('useAlert must be used within AlertProvider');
  return ctx;
}
