
"""
Salt marsh carbon calculation services.

Supported calculations:
1. Soil organic carbon stock.
2. Above-ground biomass carbon stock.
3. Annualized carbon stock change.

All outputs are measurement-based estimates,
not verified carbon credits.
"""

from .carbon_utils import (
    CarbonCalculationError,
    validate_positive_number,
    carbon_to_co2e,
    calculate_soil_carbon_stock,
    calculate_annualized_carbon_change,
)


def calculate_salt_marsh_soil_carbon(
    organic_carbon_percent,
    bulk_density_g_cm3,
    soil_depth_cm,
    area_ha,
):
    """
    Calculate salt marsh soil organic carbon stock.

    Inputs must represent measured salt marsh soil samples
    and the area to which those measurements apply.

    This calculation does not automatically account for
    sediment accretion, erosion, or spatial variability.
    """

    result = calculate_soil_carbon_stock(
        organic_carbon_percent=organic_carbon_percent,
        bulk_density_g_cm3=bulk_density_g_cm3,
        soil_depth_cm=soil_depth_cm,
        area_ha=area_ha,
    )

    result["ecosystem"] = "Salt Marsh"
    result["calculation_method"] = (
        "Measured salt marsh soil organic carbon stock"
    )

    return result


def calculate_salt_marsh_aboveground_biomass_carbon(
    dry_biomass_mg,
    area_ha,
    carbon_fraction,
):
    """
    Estimate salt marsh above-ground biomass carbon stock.

    Inputs:
        dry_biomass_mg: Total measured dry biomass in Mg.
        area_ha: Area represented by the biomass measurement.
        carbon_fraction: Documented carbon fraction between 0 and 1.

    Biomass must be measured or estimated using a documented,
    appropriate method. Vegetation cover alone is insufficient.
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
        "ecosystem": "Salt Marsh",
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


def calculate_salt_marsh_annual_carbon_change(
    initial_carbon_stock,
    final_carbon_stock,
    initial_date,
    final_date,
):
    """
    Calculate annualized change between comparable salt marsh
    carbon stock measurements.

    Both measurements must represent the same carbon pool
    and comparable sampling depth, area, location and method.

    This is not automatically an additionality-adjusted
    project sequestration rate or a verified removal.
    """

    result = calculate_annualized_carbon_change(
        initial_carbon_stock=initial_carbon_stock,
        final_carbon_stock=final_carbon_stock,
        initial_date=initial_date,
        final_date=final_date,
    )

    result["ecosystem"] = "Salt Marsh"
    result["calculation_method"] = (
        "Repeated salt marsh carbon stock measurement"
    )

    return result
