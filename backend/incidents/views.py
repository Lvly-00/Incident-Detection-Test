import logging
from datetime import datetime, timedelta
from django.db.models import Count, Q, F, Avg, DurationField, ExpressionWrapper
from django.utils import timezone
from rest_framework import viewsets, status
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated

from cameras.models import Camera
from .models import Incident
from .serializers import (
    IncidentSerializer,
    IncidentCreateSerializer,
    IncidentListSerializer,
    IncidentStatusUpdateSerializer,
)

logger = logging.getLogger(__name__)


class IncidentViewSet(viewsets.ModelViewSet):
    queryset = Incident.objects.select_related("camera", "zone", "recorded_by").all()
    permission_classes = [IsAuthenticated]
    search_fields = ["incident_type", "description", "status"]
    filterset_fields = ["incident_type", "severity", "status", "zone", "camera"]

    def get_serializer_class(self):
        if self.action == "create":
            return IncidentCreateSerializer
        if self.action == "list":
            return IncidentListSerializer
        return IncidentSerializer

    def get_queryset(self):
        qs = super().get_queryset()
        date_from = self.request.query_params.get("date_from")
        date_to = self.request.query_params.get("date_to")
        if date_from:
            qs = qs.filter(detected_at__gte=date_from)
        if date_to:
            qs = qs.filter(detected_at__lte=date_to)
        return qs

    @action(detail=False, methods=["post"], url_path="create-from-detection")
    def create_from_detection(self, request) -> Response:
        incident_type = request.data.get("incident_type")
        confidence = float(request.data.get("confidence_score", 0))
        camera_id = request.data.get("camera_id")
        bbox = request.data.get("bbox")
        evidence = request.FILES.get("evidence")
        crowd_size = request.data.get("crowd_size")

        if not incident_type or not camera_id:
            return Response({"error": "incident_type and camera_id required"}, status=400)

        from cameras.models import Camera
        try:
            camera = Camera.objects.get(id=camera_id)
        except Camera.DoesNotExist:
            return Response({"error": "Camera not found"}, status=404)

        dedup_window = timezone.now() - timedelta(minutes=10)
        recent = Incident.objects.filter(
            camera=camera,
            incident_type=incident_type,
            detected_at__gte=dedup_window,
        ).exclude(
            status__in=[Incident.Status.RESOLVED, Incident.Status.DISMISSED]
        ).first()
        if recent:
            return Response(
                IncidentSerializer(recent, context={"request": request}).data,
                status=200,
            )

        if confidence >= 0.95:
            severity = "Critical"
        elif confidence >= 0.7:
            severity = "High"
        elif confidence >= 0.4:
            severity = "Medium"
        else:
            severity = "Low"

        incident_kwargs = dict(
            incident_type=incident_type,
            severity=severity,
            status=Incident.Status.DETECTED,
            camera=camera,
            zone=camera.zone,
            location_lat=camera.latitude,
            location_lng=camera.longitude,
            confidence_score=confidence,
            description=f"AI detected {incident_type} with {confidence:.1%} confidence from {camera.name}",
            recorded_by=request.user,
        )
        if crowd_size:
            incident_kwargs["crowd_size"] = int(crowd_size)
        incident = Incident.objects.create(**incident_kwargs)

        if evidence:
            try:
                incident.evidence_image = evidence
                incident.save(update_fields=["evidence_image"])
            except Exception as e:
                logger.warning("Failed to upload evidence image: %s", e)

        from notifications.models import Notification
        priority_map = {"Critical": "Critical", "High": "High", "Medium": "Medium", "Low": "Low"}
        Notification.objects.create(
            incident=incident,
            title=f"{incident_type} Detected",
            message=f"{incident_type} detected at {camera.location_name or camera.name} with {confidence:.1%} confidence",
            notification_type=Notification.NotificationType.ALERT,
            priority=priority_map.get(severity, "Medium"),
        )

        from recommendations.models import Recommendation
        responder_map = {
            "Fire": [Recommendation.ResponderType.BFP, Recommendation.ResponderType.MDRRMO],
            "Smoke": [Recommendation.ResponderType.BFP, Recommendation.ResponderType.MDRRMO],
            "Vehicle_Accident": [Recommendation.ResponderType.PNP, Recommendation.ResponderType.MDRRMO],
            "Crowd_Formation": [Recommendation.ResponderType.BARANGAY_TANOD, Recommendation.ResponderType.PNP],
            "Flooded_Street": [Recommendation.ResponderType.MDRRMO, Recommendation.ResponderType.BARANGAY_OFFICIAL],
            "Road_Obstruction": [Recommendation.ResponderType.BARANGAY_TANOD, Recommendation.ResponderType.MDRRMO],
            "Illegal_Dumping": [Recommendation.ResponderType.BARANGAY_TANOD, Recommendation.ResponderType.BARANGAY_OFFICIAL],
            "Abandoned_Object": [Recommendation.ResponderType.BARANGAY_TANOD, Recommendation.ResponderType.BARANGAY_OFFICIAL],
        }
        action_map = {
            "Fire": Recommendation.SuggestedAction.EMERGENCY_ESCALATION,
            "Smoke": Recommendation.SuggestedAction.VERIFY_INCIDENT,
            "Vehicle_Accident": Recommendation.SuggestedAction.DISPATCH_RESPONDERS,
            "Crowd_Formation": Recommendation.SuggestedAction.DISPATCH_RESPONDERS,
            "Flooded_Street": Recommendation.SuggestedAction.EVACUATION,
            "Road_Obstruction": Recommendation.SuggestedAction.ROAD_CLEARING,
            "Illegal_Dumping": Recommendation.SuggestedAction.VERIFY_INCIDENT,
            "Abandoned_Object": Recommendation.SuggestedAction.CONTINUE_MONITORING,
        }
        responders = responder_map.get(incident_type, [Recommendation.ResponderType.BARANGAY_TANOD])
        suggested_action = action_map.get(incident_type, Recommendation.SuggestedAction.VERIFY_INCIDENT)
        for i, resp in enumerate(responders):
            Recommendation.objects.create(
                incident=incident,
                responder_type=resp,
                suggested_action=suggested_action,
                priority=severity,
                confidence_score=confidence,
                explanation=f"AI detected {incident_type} — recommended action: {suggested_action.replace('_', ' ')}",
                reasoning=f"Detection confidence: {confidence:.1%}. Assigning {resp.replace('_', ' ')} as primary responder.",
            )

        logger.info("Incident %d created from AI detection: %s @ %.1f%%", incident.id, incident_type, confidence * 100)
        return Response(IncidentSerializer(incident, context={"request": request}).data, status=201)

    @action(detail=False, methods=["delete"], url_path="delete_all")
    def delete_all(self, request) -> Response:
        count, _ = Incident.objects.all().delete()
        logger.info("User %s deleted all %d incidents", request.user, count)
        return Response({"deleted": count}, status=200)

    @action(detail=True, methods=["patch"], url_path="status")
    def status_transition(self, request, pk=None) -> Response:
        incident = self.get_object()
        serializer = IncidentStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        new_status = serializer.validated_data["status"]
        now = timezone.now()

        status_timestamps = {
            "Verified": "verified_at",
            "Responding": "responded_at",
            "Resolved": "resolved_at",
        }

        setattr(incident, "status", new_status)
        if new_status in status_timestamps:
            ts_field = status_timestamps[new_status]
            if getattr(incident, ts_field) is None:
                setattr(incident, ts_field, now)

        if new_status == Incident.Status.RESOLVED and incident.detected_at:
            incident.duration = now - incident.detected_at

        incident.save()
        logger.info("Incident %s status changed to %s", incident.id, new_status)
        return Response(IncidentSerializer(incident).data)

    @action(detail=False, methods=["get"], url_path="dashboard-stats")
    def dashboard_stats(self, request) -> Response:
        base = Incident.objects.all()
        total = base.count()
        now = timezone.now()
        today_incidents = base.filter(detected_at__date=now.date()).count()
        avg_response = (
            Incident.objects.filter(
                responded_at__isnull=False,
                detected_at__isnull=False,
            ).annotate(
                resp_time=ExpressionWrapper(
                    F("responded_at") - F("detected_at"),
                    output_field=DurationField(),
                )
            ).aggregate(avg=Avg("resp_time"))["avg"]
        )
        avg_seconds = avg_response.total_seconds() if avg_response else None
        return Response({
            "active_incidents": base.filter(~Q(status=Incident.Status.RESOLVED)).count(),
            "total_incidents": total,
            "today_incidents": today_incidents,
            "avg_response_time": avg_seconds,
            "total_cameras": Camera.objects.count(),
            "by_status": base.values("status").annotate(count=Count("id")).order_by("status"),
            "by_type": base.values("incident_type").annotate(count=Count("id")).order_by("incident_type"),
            "by_severity": base.values("severity").annotate(count=Count("id")).order_by("severity"),
        })
