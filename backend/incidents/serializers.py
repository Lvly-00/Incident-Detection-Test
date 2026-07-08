import logging
from rest_framework import serializers
from .models import Incident

logger = logging.getLogger(__name__)


class IncidentSerializer(serializers.ModelSerializer):
    camera_name = serializers.CharField(source="camera.name", read_only=True)
    zone_name = serializers.CharField(source="zone.name", read_only=True)
    recorded_by_name = serializers.SerializerMethodField()

    class Meta:
        model = Incident
        fields = [
            "id", "incident_type", "severity", "status", "camera", "camera_name",
            "zone", "zone_name", "confidence_score", "description", "location_lat",
            "location_lng", "detected_at", "verified_at", "responded_at",
            "resolved_at", "recorded_by", "recorded_by_name", "evidence_image",
            "duration", "crowd_size", "created_at", "updated_at",
        ]
        read_only_fields = [
            "id", "detected_at", "verified_at", "responded_at", "resolved_at",
            "created_at", "updated_at",
        ]

    def get_recorded_by_name(self, obj: Incident) -> str:
        if obj.recorded_by:
            return obj.recorded_by.get_full_name() or obj.recorded_by.username
        return ""


class IncidentCreateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Incident
        fields = [
            "incident_type", "severity", "camera", "zone", "confidence_score",
            "description", "location_lat", "location_lng", "evidence_image",
            "duration", "crowd_size",
        ]

    def validate_confidence_score(self, value: float) -> float:
        if not 0.0 <= value <= 1.0:
            raise serializers.ValidationError("Confidence score must be between 0.0 and 1.0.")
        return value

    def create(self, validated_data: dict) -> Incident:
        request = self.context.get("request")
        if request and hasattr(request, "user"):
            validated_data["recorded_by"] = request.user
        return super().create(validated_data)


class IncidentListSerializer(serializers.ModelSerializer):
    camera_name = serializers.CharField(source="camera.name", read_only=True)
    zone_name = serializers.CharField(source="zone.name", read_only=True)

    class Meta:
        model = Incident
        fields = [
            "id", "incident_type", "severity", "status", "camera_name",
            "zone_name", "confidence_score", "description", "detected_at",
            "duration", "crowd_size",
        ]


class IncidentStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=Incident.Status.choices)

    def validate_status(self, value: str) -> str:
        valid = [c[0] for c in Incident.Status.choices]
        if value not in valid:
            raise serializers.ValidationError(f"Status must be one of: {', '.join(valid)}")
        return value
