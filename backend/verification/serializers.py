
from bson import ObjectId
from rest_framework import serializers


class VerificationRequestSerializer(serializers.Serializer):

    project_id = serializers.CharField(max_length=24)

    reason = serializers.CharField(
        min_length=10,
        max_length=1000,
        trim_whitespace=True,
    )

    status = serializers.ChoiceField(
        choices=[
            "Pending",
            "Under Review",
            "Approved",
            "Rejected",
            "Changes Requested",
        ],
        read_only=True,
    )

    comments = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=1000,
    )

    verification_id = serializers.CharField(read_only=True)
    requested_by = serializers.IntegerField(read_only=True)
    requested_by_username = serializers.CharField(read_only=True)
    reviewed_by = serializers.IntegerField(read_only=True)
    reviewed_by_username = serializers.CharField(read_only=True)

    requested_at = serializers.DateTimeField(read_only=True)
    reviewed_at = serializers.DateTimeField(read_only=True)

    def validate_project_id(self, value):
        if not ObjectId.is_valid(value):
            raise serializers.ValidationError(
                "Enter a valid MongoDB project ID."
            )

        return value

    def validate_reason(self, value):
        value = value.strip()

        if len(value) < 10:
            raise serializers.ValidationError(
                "Please provide a meaningful verification reason."
            )

        return value


class VerificationDecisionSerializer(serializers.Serializer):

    action = serializers.ChoiceField(
        choices=[
            "approve",
            "reject",
            "request_changes",
            "start_review",
        ]
    )

    comments = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=1000,
        trim_whitespace=True,
    )

    def validate(self, attrs):
        action = attrs.get("action")
        comments = attrs.get("comments", "").strip()

        if action in ["reject", "request_changes"] and not comments:
            raise serializers.ValidationError({
                "comments": (
                    "Comments are required when permanently rejecting "
                    "a request or temporarily rejecting it for corrections."
                )
            })

        attrs["comments"] = comments

        return attrs
