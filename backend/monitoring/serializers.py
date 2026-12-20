
from bson import ObjectId
from rest_framework import serializers


class MonitoringSerializer(serializers.Serializer):

    project_id = serializers.CharField(
        max_length=24
    )

    monitoring_date = serializers.DateField()

    parameter = serializers.ChoiceField(
        choices=[
            "Mangrove Canopy Cover",
            "Above-ground Biomass",
            "Soil Organic Carbon",
            "Seagrass Coverage",
            "Water Quality",
            "Vegetation Density",
        ]
    )

    value = serializers.FloatField(
        min_value=0,
    )

    unit = serializers.CharField(
        max_length=50,
        trim_whitespace=True
    )

    method = serializers.CharField(
        max_length=150,
        min_length=3,
        trim_whitespace=True
    )

    notes = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=1000
    )

    created_at = serializers.DateTimeField(read_only=True)

    updated_at = serializers.DateTimeField(read_only=True)

    def validate_project_id(self, value):
        if not ObjectId.is_valid(value):
            raise serializers.ValidationError(
                "Enter a valid MongoDB project ID."
            )

        return value

    def validate_value(self, value):
        if value != value or value == float("inf") or value == float("-inf"):
            raise serializers.ValidationError(
                "Measurement value must be a finite number."
            )

        if value < 0:
            raise serializers.ValidationError(
                "Measurement value cannot be negative."
            )

        return value

    def validate_unit(self, value):
        if not value.strip():
            raise serializers.ValidationError(
                "Measurement unit cannot be empty."
            )

        return value.strip()

    def validate_method(self, value):
        if not value.strip():
            raise serializers.ValidationError(
                "Monitoring method cannot be empty."
            )

        return value.strip()
