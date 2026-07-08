# Barangay CCTV Incident Detection System Documentation

Welcome to the documentation for the **AI-Powered Barangay CCTV Incident Detection and Decision Support System**. This platform monitors CCTV feeds, detects public safety incidents using AI, and provides decision-support recommendations to barangay personnel.

## Quick Links

- [Setup Guide](setup-guide.md) — Installation and configuration
- [User Guide](user-guide.md) — How to use the application
- [Architecture](architecture.md) — System design and data flow
- [API Reference](api-reference.md) — Complete API endpoint documentation
- [Admin Guide](admin-guide.md) — Administration, roles, and maintenance
- [Incident Lifecycle](incident-lifecycle.md) — How incidents are created, reviewed, and resolved
- [Troubleshooting](troubleshooting.md) — Common issues and solutions

## System Overview

The system consists of three main services:

| Service | Technology | Purpose |
|---------|-----------|---------|
| **Backend** | Django REST Framework | Data management, authentication, business logic |
| **AI Service** | FastAPI + YOLOv11 | Video stream processing, incident detection, recommendation generation |
| **Frontend** | React + Vite + Mantine UI | User interface for monitoring, review, and reporting |

### Key Principles

- **Never auto-dispatches** — All recommendations require human approval
- **Evidence preservation** — Snapshots and detection data are saved as evidence
- **Modular design** — Each service is independently deployable and scalable
- **Configurable detection** — Per-type confidence thresholds are adjustable

### Supported Incident Types

| Type | Detection Method |
|------|-----------------|
| Fire | YOLOv11 + HSV-based flame detection |
| Smoke | HSV-based smoke detection |
| Traffic Accident | YOLOv11 (vehicles colliding) |
| Crowd Formation | YOLOv11 (people counting) |
| Flood | HSV-based water detection |
| Road Obstruction | YOLOv11 (objects on road) |
| Illegal Dumping | YOLOv11 (deposited objects) |
| Abandoned Object | YOLOv11 (stationary objects) |

### User Roles

| Role | Permissions |
|------|------------|
| **Viewer** | View dashboard, analytics, GIS map, incidents (read-only) |
| **Operator** | All Viewer permissions + manage cameras, review incidents, accept/reject recommendations |
| **Admin** | All Operator permissions + manage users, manage zones, full CRUD on all resources |
