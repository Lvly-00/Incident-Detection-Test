export interface User {
  id: number;
  username: string;
  email: string;
  role: 'Admin' | 'Operator' | 'Viewer';
  phone_number: string;
  barangay_zone: number | null;
}

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access: string;
  refresh: string;
}

export interface RegisterRequest {
  username: string;
  email: string;
  password: string;
  password2: string;
  role?: string;
  phone_number?: string;
}

export interface Camera {
  id: number;
  name: string;
  rtsp_url: string;
  stream_type: 'RTSP' | 'HTTP' | 'MP4' | 'EMBED';
  location_name: string;
  latitude: number;
  longitude: number;
  zone: number | null;
  zone_name?: string;
  is_active: boolean;
  status: 'Online' | 'Offline' | 'Error';
  last_seen: string | null;
  created_at: string;
  updated_at: string;
}

export interface Zone {
  id: number;
  name: string;
  barangay: string;
  boundary_coords: any;
  description: string;
  created_at: string;
}

export type IncidentType = 'Fire' | 'Smoke' | 'Vehicle_Accident' | 'Crowd_Formation' | 'Flooded_Street' | 'Road_Obstruction' | 'Illegal_Dumping' | 'Abandoned_Object';
export type Severity = 'Low' | 'Medium' | 'High' | 'Critical';
export type IncidentStatus = 'Detected' | 'Verified' | 'Responding' | 'Resolved' | 'Dismissed';

export interface Incident {
  id: number;
  incident_type: IncidentType;
  severity: Severity;
  status: IncidentStatus;
  camera: number;
  camera_name?: string;
  zone: number | null;
  zone_name?: string;
  confidence_score: number;
  description: string;
  location_lat: number | null;
  location_lng: number | null;
  detected_at: string;
  verified_at: string | null;
  responded_at: string | null;
  resolved_at: string | null;
  recorded_by: number | null;
  evidence_image: string | null;
  duration: number | null;
  crowd_size: number | null;
  created_at: string;
  updated_at: string;
}

export interface Detection {
  id: number;
  incident: number | null;
  camera: number;
  camera_name?: string;
  incident_type: IncidentType;
  confidence_score: number;
  bbox_coords: number[];
  fps: number;
  frame_timestamp: string;
  snapshot_image: string | null;
  is_verified: boolean;
  processed: boolean;
  created_at: string;
}

export type ResponderType = 'Barangay_Tanod' | 'Barangay_Official' | 'MDRRMO' | 'BFP' | 'PNP';
export type SuggestedAction = 'Verify_Incident' | 'Dispatch_Responders' | 'Road_Clearing' | 'Evacuation' | 'Emergency_Escalation' | 'Continue_Monitoring';

export interface Recommendation {
  id: number;
  incident: number;
  responder_type: ResponderType;
  suggested_action: SuggestedAction;
  priority: Severity;
  explanation: string;
  confidence_score: number;
  reasoning: string;
  is_accepted: boolean | null;
  accepted_by: number | null;
  created_at: string;
}

export type NotificationType = 'Alert' | 'Warning' | 'Info';

export interface AppNotification {
  id: number;
  incident: number | null;
  title: string;
  message: string;
  notification_type: NotificationType;
  priority: Severity;
  is_read: boolean;
  recipient: number | null;
  created_at: string;
}

export type ReportType = 'Daily' | 'Weekly' | 'Monthly';

export interface Report {
  id: number;
  title: string;
  report_type: ReportType;
  generated_by: number;
  date_range_start: string;
  date_range_end: string;
  file_pdf: string | null;
  file_excel: string | null;
  parameters: any;
  created_at: string;
}

export interface IncidentSummary {
  by_type: Record<string, number>;
  by_severity: Record<string, number>;
  by_status: Record<string, number>;
  total: number;
}

export interface HighRiskLocation {
  camera_id: number;
  camera_name: string;
  latitude: number;
  longitude: number;
  incident_count: number;
}

export interface PeakHour {
  hour: number;
  count: number;
}

export interface ResponseTime {
  incident_type: string;
  avg_response_time: number;
}

export interface TrendPoint {
  date: string;
  count: number;
}

export interface HeatmapPoint {
  lat: number;
  lng: number;
  weight: number;
}

export interface EmergencyContact {
  id: number;
  name: string;
  phone_number: string;
  incident_type: string;
  zone: number | null;
  is_active: boolean;
  created_at: string;
}

export interface DashboardStats {
  active_incidents: number;
  total_cameras: number;
  online_cameras: number;
  pending_recommendations: number;
  today_incidents: number;
  avg_response_time: number;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}
