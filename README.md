# AI-Powered Barangay CCTV Incident Detection and Decision Support System

A comprehensive web-based platform for monitoring CCTV feeds, detecting public safety incidents using AI, and providing decision support recommendations to barangay personnel.

> **Full documentation is available in the [`docs/`](docs/index.md) directory.**

## Documentation Index

| Guide | Description |
|-------|-------------|
| [📖 Documentation Home](docs/index.md) | Overview and quick links |
| [🔧 Setup Guide](docs/setup-guide.md) | Installation, configuration, adding cameras |
| [👤 User Guide](docs/user-guide.md) | How to use the application (operators) |
| [🏗️ Architecture](docs/architecture.md) | System design, data flow, security |
| [📡 API Reference](docs/api-reference.md) | Complete API endpoint documentation |
| [🛡️ Admin Guide](docs/admin-guide.md) | User management, AI config, maintenance |
| [🔄 Incident Lifecycle](docs/incident-lifecycle.md) | How incidents flow through the system |
| [❓ Troubleshooting](docs/troubleshooting.md) | Common issues and solutions |

## Core Modules

1. **CCTV Monitoring** - Multi-camera live view, switching, status monitoring, snapshot capture
2. **AI Incident Detection** - YOLOv11-based detection of fire, smoke, accidents, crowd formation, floods, road obstructions, illegal dumping, abandoned objects
3. **Automatic Incident Creation** - Automatic incident records with evidence images
4. **Incident Classification** - Severity classification based on type, duration, crowd size, location
5. **AI Decision Support** - Intelligent recommendations for responders and actions (NEVER auto-dispatches)
6. **Incident Dashboard** - Active incidents, status tracking, search, filter, sort
7. **GIS Mapping** - Barangay boundaries, camera locations, incident locations
8. **Alerts and Notifications** - Real-time alerts with priority-based notifications
9. **Reports** - Daily, weekly, monthly reports with PDF/Excel export
10. **Analytics** - Dashboards, heatmaps, trend analysis, response times

## Technology Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React + Vite + TypeScript + Mantine UI |
| Backend | Django + Django REST Framework |
| Database | MySQL |
| Cache/Queue | Redis + Celery |
| AI Engine | Python + OpenCV + Ultralytics YOLOv11 + PyTorch |
| Authentication | JWT (SimpleJWT) |
| Deployment | Docker + Docker Compose |

## Project Structure

```
Incident/
├── backend/                    # Django Backend
│   ├── config/                 # Project configuration
│   │   ├── settings.py         # Django settings
│   │   ├── urls.py             # Root URL configuration
│   │   ├── wsgi.py             # WSGI entry point
│   │   ├── asgi.py             # ASGI entry point
│   │   └── celery.py           # Celery configuration
│   ├── accounts/               # User authentication app
│   ├── zones/                  # Barangay zone management
│   ├── cameras/                # CCTV camera management
│   ├── incidents/              # Incident records
│   ├── detections/             # AI detection results
│   ├── recommendations/        # AI decision support
│   ├── notifications/          # Alert notifications
│   ├── reports/                # Report generation
│   ├── analytics/              # Analytics endpoints
│   ├── media/                  # Uploaded files
│   ├── manage.py               # Django management script
│   ├── requirements.txt        # Python dependencies
│   └── Dockerfile              # Backend container
├── ai-service/                 # AI Detection Service
│   ├── app/
│   │   ├── model_loader.py     # YOLO model singleton
│   │   ├── stream_manager.py   # Video stream management
│   │   ├── frame_processor.py  # Frame preprocessing
│   │   ├── yolo_detector.py    # YOLO inference engine
│   │   ├── confidence_filter.py# Detection filtering
│   │   ├── incident_generator.py# Incident creation
│   │   ├── recommendation_engine.py# Decision support
│   │   ├── api.py              # FastAPI REST endpoints
│   │   └── main.py             # Entry point
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/                   # React Frontend
│   ├── src/
│   │   ├── components/         # Reusable components
│   │   ├── pages/              # Page components
│   │   ├── services/           # API client services
│   │   ├── hooks/              # Custom React hooks
│   │   ├── types/              # TypeScript interfaces
│   │   ├── utils/              # Utility functions
│   │   ├── App.tsx             # Root component
│   │   ├── main.tsx            # Entry point
│   │   └── router.tsx          # Route definitions
│   ├── package.json
│   ├── vite.config.ts
│   └── Dockerfile
├── nginx/                      # Nginx configuration
│   └── default.conf
├── docker-compose.yml          # Docker Compose setup
├── .env.example                # Environment variables
└── README.md                   # This file
```

## System Architecture Diagram

```mermaid
graph TB
    subgraph "Frontend"
        REACT[React + Vite + Mantine UI]
        ROUTER[React Router]
        QUERY[TanStack Query]
        CHARTS[Recharts]
        MAP[Leaflet GIS]
    end

    subgraph "Backend"
        DJANGO[Django REST Framework]
        JWT[JWT Authentication]
        API[REST API Endpoints]
        CELERY[Celery Workers]
    end

    subgraph "AI Service"
        FASTAPI[FastAPI Server]
        YOLO[YOLOv11 Model]
        STREAM[Stream Manager]
        DETECTOR[YOLO Detector]
        FILTER[Confidence Filter]
        INCIDENT_GEN[Incident Generator]
        REC_ENGINE[Recommendation Engine]
    end

    subgraph "Data Layer"
        POSTGRES[(PostgreSQL)]
        REDIS[(Redis)]
    end

    subgraph "Video Sources"
        RTSP[RTSP Cameras]
        HTTP[HTTP Streams]
        MP4[MP4 Video Files]
    end

    RTSP --> STREAM
    HTTP --> STREAM
    MP4 --> STREAM
    STREAM --> DETECTOR
    DETECTOR --> FILTER
    FILTER --> INCIDENT_GEN
    INCIDENT_GEN --> API
    REC_ENGINE --> API
    API --> POSTGRES
    CELERY --> REDIS
    CELERY --> POSTGRES

    REACT --> API
    REACT --> FASTAPI
    MAP --> API

    FASTAPI --> YOLO
    FASTAPI --> REC_ENGINE
```

## Database ER Diagram

```mermaid
erDiagram
    User ||--o{ Incident : "recorded by"
    User ||--o{ Recommendation : "accepted by"
    User ||--o{ Notification : "receives"
    User ||--o{ Report : "generates"

    Zone ||--o{ Camera : "located in"
    Zone ||--o{ Incident : "occurs in"

    Camera ||--o{ Incident : "captures"
    Camera ||--o{ Detection : "produces"

    Incident ||--o{ Detection : "has"
    Incident ||--o{ Recommendation : "has"
    Incident ||--o{ Notification : "triggers"

    User {
        int id PK
        string username
        string email
        string role
        string phone_number
        int barangay_zone FK
        datetime date_joined
    }

    Zone {
        int id PK
        string name
        string barangay
        json boundary_coords
        text description
        datetime created_at
    }

    Camera {
        int id PK
        string name
        string rtsp_url
        string stream_type
        string location_name
        float latitude
        float longitude
        int zone FK
        bool is_active
        string status
        datetime last_seen
        datetime created_at
        datetime updated_at
    }

    Incident {
        int id PK
        string incident_type
        string severity
        string status
        int camera FK
        int zone FK
        float confidence_score
        text description
        float location_lat
        float location_lng
        datetime detected_at
        datetime verified_at
        datetime responded_at
        datetime resolved_at
        int recorded_by FK
        string evidence_image
        int duration
        int crowd_size
        datetime created_at
        datetime updated_at
    }

    Detection {
        int id PK
        int incident FK
        int camera FK
        string incident_type
        float confidence_score
        json bbox_coords
        float fps
        datetime frame_timestamp
        string snapshot_image
        bool is_verified
        bool processed
        datetime created_at
    }

    Recommendation {
        int id PK
        int incident FK
        string responder_type
        string suggested_action
        string priority
        text explanation
        float confidence_score
        text reasoning
        bool is_accepted
        int accepted_by FK
        datetime created_at
    }

    Notification {
        int id PK
        int incident FK
        string title
        text message
        string notification_type
        string priority
        bool is_read
        int recipient FK
        datetime created_at
    }

    Report {
        int id PK
        string title
        string report_type
        int generated_by FK
        datetime date_range_start
        datetime date_range_end
        string file_pdf
        string file_excel
        json parameters
        datetime created_at
    }
```

## Use Case Diagram

```mermaid
graph TB
    subgraph "Actors"
        OPERATOR[Operator]
        ADMIN[Administrator]
        VIEWER[Viewer]
        AI[A.I. System]
    end

    subgraph "System"
        UC1[Monitor CCTV Feeds]
        UC2[Detect Incidents]
        UC3[Create Incident Reports]
        UC4[Classify Severity]
        UC5[Generate Recommendations]
        UC6[Manage Cameras]
        UC7[View Dashboard]
        UC8[Generate Reports]
        UC9[View Analytics]
        UC10[Manage Users]
        UC11[View GIS Map]

        UC1 --> UC2
        UC2 --> UC3
        UC3 --> UC4
        UC4 --> UC5
    end

    OPERATOR --> UC1
    OPERATOR --> UC7
    OPERATOR --> UC8
    OPERATOR --> UC9
    OPERATOR --> UC11
    VIEWER --> UC7
    VIEWER --> UC9
    VIEWER --> UC11
    ADMIN --> UC6
    ADMIN --> UC10
    AI --> UC2
    AI --> UC5
```

## Sequence Diagram (Incident Detection Flow)

```mermaid
sequenceDiagram
    participant Camera as CCTV Camera
    participant Stream as Stream Manager
    participant Detector as YOLO Detector
    participant Filter as Confidence Filter
    participant Engine as Recommendation Engine
    participant API as Backend API
    participant DB as Database
    participant Frontend as Dashboard UI

    Camera->>Stream: Video Frame
    Stream->>Detector: Forward Frame
    Detector->>Detector: Run YOLOv11 Inference
    Detector->>Filter: Detection Results

    alt Confidence >= Threshold
        Filter->>API: Create Detection Record
        Filter->>API: Create Incident Record
        API->>DB: Save Incident
        API->>Engine: Generate Recommendations
        Engine->>Engine: Analyze Incident Data
        Engine->>API: Return Recommendations
        API->>DB: Save Recommendations
        API->>API: Create Notification
        API->>Frontend: Push Alert (WebSocket/Polling)
        Frontend->>Frontend: Update Dashboard
        Frontend->>Frontend: Show Recommendation
    else Confidence < Threshold
        Filter->>API: Log Low Confidence Detection
    end

    Operator->>Frontend: Review Recommendation
    Operator->>API: Accept/Reject
    API->>DB: Update Recommendation Status
    API->>Frontend: Confirm Action
```

## Installation Guide

### Prerequisites

- Docker and Docker Compose
- Git
- Node.js 20+ (for local frontend development)
- Python 3.11+ (for local backend development)

### Quick Start with Docker

1. Clone the repository:
   ```bash
   git clone <repository-url>
   cd Incident
   ```

2. Start all services:
   ```bash
   docker-compose up -d
   ```

3. Create a superuser:
   ```bash
   docker-compose exec backend python manage.py createsuperuser
   ```

4. Access the application:
   - Frontend: http://localhost
   - Backend API: http://localhost/api/
   - API Docs (Swagger): http://localhost/api/docs/
   - API Docs (ReDoc): http://localhost/api/redoc/
   - AI Service: http://localhost:8005/health

### Manual Setup (Development)

#### Backend Setup

1. Navigate to backend:
   ```bash
   cd backend
   ```

2. Create virtual environment:
   ```bash
   python -m venv venv
   source venv/bin/activate  # Linux/Mac
   venv\Scripts\activate     # Windows
   ```

3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

4. Configure environment variables (copy from `.env.example`):
   ```bash
   cp .env.example .env
   ```

5. Run migrations:
   ```bash
   python manage.py migrate
   ```

6. Create superuser:
   ```bash
   python manage.py createsuperuser
   ```

7. Start development server:
   ```bash
   python manage.py runserver
   ```

#### Frontend Setup

1. Navigate to frontend:
   ```bash
   cd frontend
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Start development server:
   ```bash
   npm run dev
   ```

#### AI Service Setup

1. Navigate to AI service:
   ```bash
   cd ai-service
   ```

2. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

3. Start the service:
   ```bash
   python -m app.main
   ```

## API Documentation

### Authentication

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/auth/token/` | POST | Obtain JWT token |
| `/api/auth/token/refresh/` | POST | Refresh JWT token |
| `/api/auth/register/` | POST | Register new user |
| `/api/auth/profile/` | GET/PATCH | User profile |

### Cameras

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/cameras/` | GET | List all cameras |
| `/api/cameras/` | POST | Add a camera |
| `/api/cameras/{id}/` | GET | Camera details |
| `/api/cameras/{id}/` | PUT | Update camera |
| `/api/cameras/{id}/` | DELETE | Remove camera |
| `/api/cameras/{id}/status_update/` | POST | Update camera status |
| `/api/cameras/{id}/snapshot/` | GET | Capture snapshot |

### Incidents

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/incidents/` | GET | List incidents (filterable) |
| `/api/incidents/` | POST | Create incident |
| `/api/incidents/{id}/` | GET | Incident details |
| `/api/incidents/{id}/status_transition/` | POST | Change incident status |
| `/api/incidents/dashboard_stats/` | GET | Dashboard statistics |

### Detections

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/detections/` | GET | List detections |
| `/api/detections/{id}/` | GET | Detection details |

### Recommendations

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/recommendations/` | GET | List recommendations |
| `/api/recommendations/{id}/` | GET | Recommendation details |
| `/api/recommendations/{id}/accept_reject/` | POST | Accept/reject recommendation |

### Notifications

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/notifications/` | GET | List notifications |
| `/api/notifications/{id}/mark_read/` | POST | Mark notification as read |
| `/api/notifications/mark_all_read/` | POST | Mark all as read |
| `/api/notifications/unread_count/` | GET | Get unread count |

### Reports

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/reports/` | GET | List reports |
| `/api/reports/{id}/` | GET | Report details |
| `/api/reports/generate/` | POST | Generate new report |
| `/api/reports/{id}/download_pdf/` | GET | Download PDF report |
| `/api/reports/{id}/download_excel/` | GET | Download Excel report |

### Analytics

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/analytics/incident_summary/` | GET | Incident counts by type/severity/status |
| `/api/analytics/high_risk_locations/` | GET | High-risk camera locations |
| `/api/analytics/peak_hours/` | GET | Peak incident hours |
| `/api/analytics/response_times/` | GET | Average response times |
| `/api/analytics/severity_distribution/` | GET | Severity distribution |
| `/api/analytics/trend_analysis/` | GET | Daily incident trends |
| `/api/analytics/heatmap_data/` | GET | Geo-located incident data |

### AI Service Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/ai/health` | GET | Service health check |
| `/ai/cameras` | GET | List registered cameras |
| `/ai/cameras/register` | POST | Register camera for AI |
| `/ai/cameras/{id}/deregister` | POST | Remove camera from AI |
| `/ai/cameras/{id}/frame` | GET | Get camera frame |
| `/ai/cameras/{id}/detect` | GET | Detect on camera |
| `/ai/detect/frame` | POST | Detect on uploaded frame |
| `/ai/incidents/create` | POST | Create incident from detection |
| `/ai/recommendations/generate` | POST | Generate recommendations |
| `/ai/stream/{id}/video` | GET | MJPEG video stream |
| `/ai/config` | GET/POST | Get/update configuration |

## Testing Instructions

### Backend Tests

```bash
cd backend
python manage.py test
```

### Frontend Tests

```bash
cd frontend
npm run lint
```

### AI Service Tests

```bash
cd ai-service
python -m pytest
```

### Test Video Streams

The system supports these video sources for testing:

- **RTSP**: `rtsp://localhost:8554/camera1`
- **HTTP**: `http://example.com/stream.mjpg`
- **MP4**: `videos/fire.mp4` (local files)

Add cameras through the frontend UI or API to start monitoring.

## Key Design Decisions

1. **No Automated Dispatch**: The system never automatically dispatches responders. All recommendations require human approval.

2. **Modular AI Architecture**: The AI service is separate from the main backend, allowing independent scaling and updates.

3. **Video Source Abstraction**: RTSP, HTTP, and MP4 sources are abstracted behind a common interface, allowing future hardware integration without architecture changes.

4. **Real-time Updates**: Dashboard data auto-refreshes via polling (configurable intervals). WebSocket support can be added for instant updates.

5. **Evidence Preservation**: All detections save snapshot images as evidence, maintaining a complete audit trail.

## License

This project is developed for academic/capstone purposes.
