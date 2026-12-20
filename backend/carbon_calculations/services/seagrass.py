
"""
Seagrass carbon calculation services.

Supported calculations:
1. Seagrass soil organic carbon stock.
2. Above-ground biomass carbon stock.
3. Annualized carbon stock change.

These are measurement-based estimates, not verified carbon credits.
"""

from .carbon_utils import (
    CarbonCalculationError,
    validate_positive_number,
    carbon_to_co2e,
    calculate_soil_carbon_stock,
    calculate_annualized_carbon_change,
)


def calculate_seagrass_soil_carbon(
    organic_carbon_percent,
    bulk_density_g_cm3,
    soil_depth_cm,
    area_ha,
):
    """
    Calculate soil organic carbon stock for a seagrass area.

    Inputs must represent the sampled seagrass sediment and
    the project area to which the result is being applied.

    The calculation does not automatically account for
    sediment erosion, burial, or spatial variability.
    """

    result = calculate_soil_carbon_stock(
        organic_carbon_percent=organic_carbon_percent,
        bulk_density_g_cm3=bulk_density_g_cm3,
        soil_depth_cm=soil_depth_cm,
        area_ha=area_ha,
    )

    result["ecosystem"] = "Seagrass"
    result["calculation_method"] = (
        "Measured seagrass sediment organic carbon stock"
    )

    return result


def calculate_seagrass_aboveground_biomass_carbon(
    dry_biomass_mg,
    area_ha,
    carbon_fraction,
):
    """
    Estimate seagrass above-ground biomass carbon stock.

    Inputs:
        dry_biomass_mg: Total measured dry biomass in Mg.
        area_ha: Area represented by the biomass measurement.
        carbon_fraction: Documented carbon fraction between 0 and 1.

    Do not derive biomass from seagrass coverage percentage.
    The carbon fraction must be supported by appropriate
    measurements or a documented scientific reference.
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
        "ecosystem": "Seagrass",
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


def calculate_seagrass_annual_carbon_change(
    initial_carbon_stock,
    final_carbon_stock,
    initial_date,
    final_date,
):
    """
    Calculate annualized change between comparable seagrass
    carbon stock measurements.

    Measurements must use comparable sampling depths,
    sediment/biomass pools, locations, methods and units.

    This result is not automatically a verified project removal.
    """

    result = calculate_annualized_carbon_change(
        initial_carbon_stock=initial_carbon_stock,
        final_carbon_stock=final_carbon_stock,
        initial_date=initial_date,
        final_date=final_date,
    )

    result["ecosystem"] = "Seagrass"
    result["calculation_method"] = (
        "Repeated seagrass carbon stock measurement"
    )

    return result
