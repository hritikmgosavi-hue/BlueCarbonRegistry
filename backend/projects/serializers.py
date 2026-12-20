
import math

from rest_framework import serializers


class ProjectSerializer(serializers.Serializer):

    project_id = serializers.CharField(read_only=True)

    name = serializers.CharField(max_length=200)

    location = serializers.CharField(max_length=200)

    state = serializers.CharField(
        max_length=100,
        required=False,
        allow_blank=True
    )

    latitude = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=-90,
        max_value=90
    )

    longitude = serializers.FloatField(
        required=False,
        allow_null=True,
        min_value=-180,
        max_value=180
    )

    ecosystem = serializers.CharField(max_length=100)

    area = serializers.FloatField(min_value=0)

    # GeoJSON Polygon boundary
    boundary = serializers.JSONField(
        required=False,
        allow_null=True
    )

    status = serializers.ChoiceField(
        choices=[
            "Planning",
            "Ongoing",
            "Under Verification",
            "Verified",
            "Completed",
        ]
    )

    description = serializers.CharField(
        required=False,
        allow_blank=True
    )

    start_date = serializers.DateField(
        required=False,
        allow_null=True
    )

    created_at = serializers.DateTimeField(read_only=True)

    updated_at = serializers.DateTimeField(read_only=True)

    def validate_boundary(self, value):

        if value is None:
            return value

        if not isinstance(value, dict):
            raise serializers.ValidationError(
                "Boundary must be a GeoJSON Polygon object."
            )

        if value.get("type") != "Polygon":
            raise serializers.ValidationError(
                "Boundary type must be Polygon."
            )

        coordinates = value.get("coordinates")

        if not isinstance(coordinates, list) or not coordinates:
            raise serializers.ValidationError(
                "Boundary coordinates are required."
            )

        for ring in coordinates:

            if not isinstance(ring, list) or len(ring) < 4:
                raise serializers.ValidationError(
                    "Each polygon ring must contain at least 4 positions."
                )

            validated_positions = []

            for position in ring:

                if not isinstance(position, (list, tuple)) or len(position) < 2:
                    raise serializers.ValidationError(
                        "Each position must contain longitude and latitude."
                    )

                longitude, latitude = position[0], position[1]

                if (
                    isinstance(longitude, bool)
                    or isinstance(latitude, bool)
                    or not isinstance(longitude, (int, float))
                    or not isinstance(latitude, (int, float))
                ):
                    raise serializers.ValidationError(
                        "Coordinates must be numeric."
                    )

                if not math.isfinite(longitude) or not math.isfinite(latitude):
                    raise serializers.ValidationError(
                        "Coordinates must be finite numbers."
                    )

                if not -180 <= longitude <= 180:
                    raise serializers.ValidationError(
                        "Longitude must be between -180 and 180."
                    )

                if not -90 <= latitude <= 90:
                    raise serializers.ValidationError(
                        "Latitude must be between -90 and 90."
                    )

                validated_positions.append([longitude, latitude])

            if validated_positions[0] != validated_positions[-1]:
                raise serializers.ValidationError(
                    "Polygon rings must be closed."
                )

        return value
