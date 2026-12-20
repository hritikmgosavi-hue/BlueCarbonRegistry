from rest_framework import serializers


APPROVED_QUANTITY_UNITS = (
    "Mg C",
    "Mg CO2e",
    "Mg C/year",
    "Mg CO2e/year",
)


class CarbonReviewDecisionSerializer(serializers.Serializer):

    action = serializers.ChoiceField(
        choices=[
            "start_review",
            "approve",
            "reject",
            "request_changes",
        ]
    )

    comments = serializers.CharField(
        required=False,
        allow_blank=True,
        max_length=2000,
        trim_whitespace=True,
    )

    approved_quantity = serializers.FloatField(
        required=False,
        min_value=0.000001,
    )

    approved_quantity_unit = serializers.ChoiceField(
        choices=APPROVED_QUANTITY_UNITS,
        required=False,
    )

    approval_justification = serializers.CharField(
        required=False,
        allow_blank=False,
        min_length=10,
        max_length=2000,
        trim_whitespace=True,
    )

    def validate(self, attrs):
        action = attrs["action"]
        comments = attrs.get("comments", "").strip()

        if action in ("reject", "request_changes") and not comments:
            raise serializers.ValidationError({
                "comments": (
                    "Reviewer comments are required when rejecting "
                    "a calculation or requesting changes."
                )
            })

        approval_fields = (
            "approved_quantity",
            "approved_quantity_unit",
            "approval_justification",
        )

        if action == "approve":
            missing = [
                field
                for field in approval_fields
                if field not in attrs
            ]

            if missing:
                raise serializers.ValidationError({
                    field: "This field is required for approval."
                    for field in missing
                })

        else:
            supplied = [
                field
                for field in approval_fields
                if field in attrs
            ]

            if supplied:
                raise serializers.ValidationError({
                    field: (
                        "This field is only allowed when approving "
                        "a carbon calculation."
                    )
                    for field in supplied
                })

        attrs["comments"] = comments

        if "approval_justification" in attrs:
            attrs["approval_justification"] = (
                attrs["approval_justification"].strip()
            )

        return attrs
