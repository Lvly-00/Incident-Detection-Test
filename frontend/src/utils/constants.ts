export const INCIDENT_TYPES = [
  'Fire',
  'Smoke',
  'Vehicle_Accident',
  'Crowd_Formation',
  'Flooded_Street',
  'Road_Obstruction',
  'Illegal_Dumping',
  'Abandoned_Object',
] as const;

export const SEVERITY_LEVELS = ['Low', 'Medium', 'High', 'Critical'] as const;

export const INCIDENT_STATUSES = ['Detected', 'Verified', 'Responding', 'Resolved', 'Dismissed'] as const;

export const STREAM_TYPES = ['RTSP', 'HTTP', 'MP4'] as const;

export const RESPONDER_TYPES = [
  'Barangay_Tanod',
  'Barangay_Official',
  'MDRRMO',
  'BFP',
  'PNP',
] as const;

export const SUGGESTED_ACTIONS = [
  'Verify_Incident',
  'Dispatch_Responders',
  'Road_Clearing',
  'Evacuation',
  'Emergency_Escalation',
  'Continue_Monitoring',
] as const;

export const INCIDENT_COLORS: Record<string, string> = {
  Fire: '#FF4444',
  Smoke: '#FF8800',
  Vehicle_Accident: '#FFAA00',
  Crowd_Formation: '#CC44FF',
  Flooded_Street: '#44AAFF',
  Road_Obstruction: '#FF6600',
  Illegal_Dumping: '#88AA44',
  Abandoned_Object: '#AA8844',
};

export const SEVERITY_COLORS: Record<string, string> = {
  Low: '#888888',
  Medium: '#FFAA00',
  High: '#FF6600',
  Critical: '#FF0000',
};

export const STATUS_COLORS: Record<string, string> = {
  Detected: '#FF4444',
  Verified: '#FFAA00',
  Responding: '#44AAFF',
  Resolved: '#44CC44',
  Dismissed: '#888888',
};

export const PRIORITY_COLORS: Record<string, string> = {
  Low: '#888888',
  Medium: '#FFAA00',
  High: '#FF6600',
  Critical: '#FF0000',
};
