
"""
Mangrove carbon calculation services.

Supported calculations:
1. Soil organic carbon stock.
2. Above-ground biomass carbon stock.
3. Annualized carbon stock change.

All outputs are estimates, not verified carbon credits.

Units:
- Carbon: Mg C (metric tonnes of carbon)
- CO2 equivalent: Mg CO2e
- Area: hectares
- Biomass: Mg dry matter
"""

from .carbon_utils import (
    CarbonCalculationError,
    validate_positive_number,
    carbon_to_co2e,
    calculate_soil_carbon_stock,
    calculate_annualized_carbon_change,
)


def calculate_mangrove_soil_carbon(
    organic_carbon_percent,
    bulk_density_g_cm3,
    soil_depth_cm,
    area_ha,
):
    """
    Calculate mangrove soil organic carbon stock.

    Requires measured soil organic carbon percentage,
    dry bulk density, soil depth and project area.

    This function calculates stock, not annual sequestration.
    """

    result = calculate_soil_carbon_stock(
        organic_carbon_percent=organic_carbon_percent,
        bulk_density_g_cm3=bulk_density_g_cm3,
        soil_depth_cm=soil_depth_cm,
        area_ha=area_ha,
    )

    result["ecosystem"] = "Mangrove"
    result["calculation_method"] = (
        "Measured soil organic carbon stock"
    )

    return result


def calculate_mangrove_aboveground_biomass_carbon(
    dry_biomass_mg,
    area_ha,
    carbon_fraction,
):
    """
    Estimate above-ground biomass carbon stock.

    Inputs:
        dry_biomass_mg:
            Total measured dry above-ground biomass in Mg.

        area_ha:
            Area represented by the biomass measurement.

        carbon_fraction:
            Measured or scientifically justified carbon fraction
            expressed as a decimal between 0 and 1.

    Important:
        Do not use canopy cover or vegetation density as biomass.
        Do not assume a universal carbon fraction.
        The input biomass must represent the stated area.
    """

    dry_biomass_mg = validate_positive_number(
        dry_biomass_mg,
        "Dry biomass",
        allow_zero=True,
    )

    area_ha = validate_positive_number(
        area_ha,
        "Project area",
    )

    carbon_fraction = validate_positive_number(
        carbon_fraction,
        "Carbon fraction",
        allow_zero=True,
    )

    if carbon_fraction > 1:
        raise CarbonCalculationError(
            "Carbon fraction must be between 0 and 1."
        )

    biomass_carbon_stock = (
        dry_biomass_mg * carbon_fraction
    )

    biomass_carbon_per_ha = (
        biomass_carbon_stock / area_ha
    )

    co2e_stock = carbon_to_co2e(
        biomass_carbon_stock
    )

    return {
        "ecosystem": "Mangrove",
        "calculation_type": "ABOVEGROUND_BIOMASS_CARBON_STOCK",
        "dry_biomass_mg": dry_biomass_mg,
        "area_ha": area_ha,
        "carbon_fraction": carbon_fraction,
        "biomass_carbon_stock_mg_c": biomass_carbon_stock,
        "biomass_carbon_stock_mg_c_per_ha": (
            biomass_carbon_per_ha
        ),
        "biomass_co2e_stock_mg": co2e_stock,
        "is_annual_sequestration": False,
        "is_verified_carbon_credit": False,
    }


def calculate_mangrove_annual_carbon_change(
    initial_carbon_stock,
    final_carbon_stock,
    initial_date,
    final_date,
):
    """
    Calculate annualized change between comparable mangrove
    carbon stock measurements.

    Both measurements must use:
    - The same carbon pool.
    - Comparable sampling locations and methods.
    - Consistent area and measurement units.

    The result is not automatically a verified project removal.
    """

    result = calculate_annualized_carbon_change(
        initial_carbon_stock=initial_carbon_stock,
        final_carbon_stock=final_carbon_stock,
        initial_date=initial_date,
        final_date=final_date,
    )

    result["ecosystem"] = "Mangrove"
    result["calculation_method"] = (
        "Repeated carbon stock measurement"
    )

    return result
