"""
Common scientific utilities for the Blue Carbon Registry.

Units:
- Carbon stock: Mg C (metric tonnes of carbon)
- CO2 equivalent: Mg CO2e
- Area: hectares
- Bulk density: g/cm3
- Soil depth: cm
- Organic carbon concentration: percentage
"""

import math
from datetime import date, datetime


# Molecular weight ratio of CO2 to elemental carbon.
CO2_TO_C_RATIO = 44.0 / 12.0


class CarbonCalculationError(ValueError):
    """Raised when carbon calculation inputs or results are invalid."""


def validate_positive_number(value, field_name, allow_zero=False):
    """Validate a finite numerical input and return it as a float."""

    if isinstance(value, bool):
        raise CarbonCalculationError(
            f"{field_name} must be a valid number."
        )

    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        raise CarbonCalculationError(
            f"{field_name} must be a valid number."
        )

    if not math.isfinite(number):
        raise CarbonCalculationError(
            f"{field_name} must be finite."
        )

    if allow_zero:
        if number < 0:
            raise CarbonCalculationError(
                f"{field_name} cannot be negative."
            )
    elif number <= 0:
        raise CarbonCalculationError(
            f"{field_name} must be greater than zero."
        )

    return number


def validate_calculated_result(value, field_name):
    """
    Ensure a calculated result is finite.

    Prevents overflow, infinity and NaN from being returned
    or stored as scientific calculation results.
    """

    if not math.isfinite(value):
        raise CarbonCalculationError(
            f"{field_name} produced an invalid numerical result."
        )

    return value


def carbon_to_co2e(carbon_amount):
    """
    Convert carbon mass into equivalent CO2 mass.

    Input: Mg C
    Output: Mg CO2e
    """

    carbon_amount = validate_positive_number(
        carbon_amount,
        "Carbon amount",
        allow_zero=True,
    )

    co2e_amount = carbon_amount * CO2_TO_C_RATIO

    return validate_calculated_result(
        co2e_amount,
        "CO2 equivalent conversion",
    )


def calculate_soil_carbon_stock(
    organic_carbon_percent,
    bulk_density_g_cm3,
    soil_depth_cm,
    area_ha,
):
    """
    Estimate soil organic carbon stock.

    Formula:
        SOC (Mg C/ha) =
        Organic carbon fraction
        * Bulk density (Mg/m3)
        * Soil depth (m)
        * 10,000 m2/ha

    Equivalent simplified formula:
        SOC (Mg C/ha) =
        organic_carbon_percent
        * bulk_density_g_cm3
        * soil_depth_cm

    Assumptions:
        - Mineral soil calculation.
        - Bulk density is dry soil bulk density.
        - Organic carbon is expressed as a percentage by mass.
        - Soil depth is expressed in centimetres.
        - No coarse-fragment correction is applied.
        - Measurements represent the stated project area.

    Returns stock estimates, not verified carbon credits.
    """

    organic_carbon_percent = validate_positive_number(
        organic_carbon_percent,
        "Organic carbon percentage",
        allow_zero=True,
    )

    bulk_density_g_cm3 = validate_positive_number(
        bulk_density_g_cm3,
        "Bulk density",
    )

    soil_depth_cm = validate_positive_number(
        soil_depth_cm,
        "Soil depth",
    )

    area_ha = validate_positive_number(
        area_ha,
        "Project area",
    )

    if organic_carbon_percent > 100:
        raise CarbonCalculationError(
            "Organic carbon percentage cannot exceed 100."
        )

    carbon_stock_per_ha = (
        organic_carbon_percent
        * bulk_density_g_cm3
        * soil_depth_cm
    )

    validate_calculated_result(
        carbon_stock_per_ha,
        "Soil carbon stock per hectare",
    )

    total_carbon_stock = carbon_stock_per_ha * area_ha

    validate_calculated_result(
        total_carbon_stock,
        "Total soil carbon stock",
    )

    total_co2e_stock = carbon_to_co2e(
        total_carbon_stock
    )

    return {
        "organic_carbon_percent": organic_carbon_percent,
        "bulk_density_g_cm3": bulk_density_g_cm3,
        "soil_depth_cm": soil_depth_cm,
        "area_ha": area_ha,
        "soil_carbon_stock_mg_c_per_ha": carbon_stock_per_ha,
        "total_soil_carbon_stock_mg_c": total_carbon_stock,
        "total_soil_carbon_stock_mg_co2e": total_co2e_stock,
        "calculation_type": "SOIL_CARBON_STOCK",
        "is_annual_sequestration": False,
        "is_verified_carbon_credit": False,
    }


def calculate_annualized_carbon_change(
    initial_carbon_stock,
    final_carbon_stock,
    initial_date,
    final_date,
):
    """
    Calculate the annualized difference between two comparable
    carbon stock measurements.

    Inputs:
        Initial and final carbon stock in Mg C.
        Initial and final dates as date objects or ISO strings.

    Positive result:
        Increase in measured carbon stock.

    Negative result:
        Decrease in measured carbon stock.

    This is an annualized stock change, not automatically
    an additionality-adjusted project sequestration rate.
    """

    initial_carbon_stock = validate_positive_number(
        initial_carbon_stock,
        "Initial carbon stock",
        allow_zero=True,
    )

    final_carbon_stock = validate_positive_number(
        final_carbon_stock,
        "Final carbon stock",
        allow_zero=True,
    )

    try:
        if isinstance(initial_date, datetime):
            raise CarbonCalculationError(
                "Initial date must be a date without a time component."
            )

        if isinstance(final_date, datetime):
            raise CarbonCalculationError(
                "Final date must be a date without a time component."
            )

        if isinstance(initial_date, str):
            initial_date = date.fromisoformat(initial_date)

        if isinstance(final_date, str):
            final_date = date.fromisoformat(final_date)

    except (TypeError, ValueError):
        raise CarbonCalculationError(
            "Dates must use valid ISO format (YYYY-MM-DD)."
        )

    if not isinstance(initial_date, date):
        raise CarbonCalculationError(
            "Initial date is invalid."
        )

    if not isinstance(final_date, date):
        raise CarbonCalculationError(
            "Final date is invalid."
        )

    elapsed_days = (final_date - initial_date).days

    if elapsed_days <= 0:
        raise CarbonCalculationError(
            "Final date must be later than initial date."
        )

    elapsed_years = elapsed_days / 365.2425

    carbon_change = (
        final_carbon_stock - initial_carbon_stock
    )

    validate_calculated_result(
        carbon_change,
        "Carbon stock change",
    )

    annualized_carbon_change = (
        carbon_change / elapsed_years
    )

    validate_calculated_result(
        annualized_carbon_change,
        "Annualized carbon stock change",
    )

    annualized_co2e_change = (
        annualized_carbon_change * CO2_TO_C_RATIO
    )

    validate_calculated_result(
        annualized_co2e_change,
        "Annualized CO2 equivalent change",
    )

    return {
        "initial_carbon_stock_mg_c": initial_carbon_stock,
        "final_carbon_stock_mg_c": final_carbon_stock,
        "carbon_stock_change_mg_c": carbon_change,
        "elapsed_days": elapsed_days,
        "elapsed_years": elapsed_years,
        "annualized_carbon_change_mg_c_per_year": annualized_carbon_change,
        "annualized_co2e_change_mg_per_year": annualized_co2e_change,
        "calculation_type": "ANNUALIZED_CARBON_STOCK_CHANGE",
        "is_verified_carbon_credit": False,
    }
