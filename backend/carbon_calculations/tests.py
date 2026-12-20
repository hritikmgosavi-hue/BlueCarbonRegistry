
from datetime import date

from django.test import SimpleTestCase

from .services.carbon_utils import (
    CarbonCalculationError,
    carbon_to_co2e,
    calculate_soil_carbon_stock,
    calculate_annualized_carbon_change,
)

from .services.mangrove import (
    calculate_mangrove_soil_carbon,
    calculate_mangrove_aboveground_biomass_carbon,
    calculate_mangrove_annual_carbon_change,
)

from .services.seagrass import (
    calculate_seagrass_soil_carbon,
    calculate_seagrass_aboveground_biomass_carbon,
    calculate_seagrass_annual_carbon_change,
)

from .services.salt_marsh import (
    calculate_salt_marsh_soil_carbon,
    calculate_salt_marsh_aboveground_biomass_carbon,
    calculate_salt_marsh_annual_carbon_change,
)


class CarbonUtilsTests(SimpleTestCase):

    def test_carbon_to_co2e(self):
        self.assertAlmostEqual(carbon_to_co2e(12), 44.0)

    def test_soil_carbon_stock(self):
        result = calculate_soil_carbon_stock(
            organic_carbon_percent=2.0,
            bulk_density_g_cm3=1.2,
            soil_depth_cm=30,
            area_ha=1,
        )

        self.assertAlmostEqual(
            result["soil_carbon_stock_mg_c_per_ha"], 72.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_c"], 72.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_co2e"], 264.0
        )
        self.assertFalse(result["is_annual_sequestration"])
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_soil_carbon_stock_for_multiple_hectares(self):
        result = calculate_soil_carbon_stock(
            organic_carbon_percent=2.0,
            bulk_density_g_cm3=1.2,
            soil_depth_cm=30,
            area_ha=10,
        )

        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_c"], 720.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_co2e"], 2640.0
        )

    def test_annualized_carbon_change(self):
        result = calculate_annualized_carbon_change(
            initial_carbon_stock=100,
            final_carbon_stock=120,
            initial_date=date(2024, 1, 1),
            final_date=date(2025, 1, 1),
        )

        self.assertGreater(result["elapsed_years"], 0)
        self.assertAlmostEqual(
            result["carbon_stock_change_mg_c"], 20.0
        )
        self.assertAlmostEqual(
            result["annualized_carbon_change_mg_c_per_year"],
            20.0 / result["elapsed_years"],
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_negative_carbon_stock_is_rejected(self):
        with self.assertRaises(CarbonCalculationError):
            carbon_to_co2e(-10)

    def test_zero_bulk_density_is_rejected(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_soil_carbon_stock(
                organic_carbon_percent=2.0,
                bulk_density_g_cm3=0,
                soil_depth_cm=30,
                area_ha=1,
            )

    def test_invalid_date_order_is_rejected(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_annualized_carbon_change(
                initial_carbon_stock=100,
                final_carbon_stock=120,
                initial_date=date(2025, 1, 1),
                final_date=date(2024, 1, 1),
            )


class MangroveCalculationTests(SimpleTestCase):

    def test_mangrove_soil_carbon(self):
        result = calculate_mangrove_soil_carbon(
            organic_carbon_percent=2.0,
            bulk_density_g_cm3=1.2,
            soil_depth_cm=30,
            area_ha=10,
        )

        self.assertEqual(result["ecosystem"], "Mangrove")
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_c"], 720.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_co2e"], 2640.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_mangrove_biomass_carbon(self):
        result = calculate_mangrove_aboveground_biomass_carbon(
            dry_biomass_mg=100,
            area_ha=10,
            carbon_fraction=0.47,
        )

        self.assertEqual(result["ecosystem"], "Mangrove")
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c"], 47.0
        )
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c_per_ha"], 4.7
        )
        self.assertAlmostEqual(
            result["biomass_co2e_stock_mg"], 47.0 * 44.0 / 12.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_mangrove_biomass_rejects_invalid_fraction(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_mangrove_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=10,
                carbon_fraction=1.5,
            )

    def test_mangrove_biomass_rejects_zero_area(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_mangrove_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=0,
                carbon_fraction=0.47,
            )

    def test_mangrove_annual_carbon_change(self):
        result = calculate_mangrove_annual_carbon_change(
            initial_carbon_stock=100,
            final_carbon_stock=120,
            initial_date=date(2024, 1, 1),
            final_date=date(2025, 1, 1),
        )

        self.assertEqual(result["ecosystem"], "Mangrove")
        self.assertAlmostEqual(
            result["carbon_stock_change_mg_c"], 20.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_mangrove_annual_change_rejects_invalid_dates(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_mangrove_annual_carbon_change(
                initial_carbon_stock=100,
                final_carbon_stock=120,
                initial_date=date(2025, 1, 1),
                final_date=date(2024, 1, 1),
            )


class SeagrassCalculationTests(SimpleTestCase):

    def test_seagrass_soil_carbon(self):
        result = calculate_seagrass_soil_carbon(
            organic_carbon_percent=2.0,
            bulk_density_g_cm3=1.2,
            soil_depth_cm=30,
            area_ha=10,
        )

        self.assertEqual(result["ecosystem"], "Seagrass")
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_c"], 720.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_co2e"], 2640.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_seagrass_biomass_carbon(self):
        result = calculate_seagrass_aboveground_biomass_carbon(
            dry_biomass_mg=100,
            area_ha=10,
            carbon_fraction=0.40,
        )

        self.assertEqual(result["ecosystem"], "Seagrass")
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c"], 40.0
        )
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c_per_ha"], 4.0
        )
        self.assertAlmostEqual(
            result["biomass_co2e_stock_mg"],
            40.0 * 44.0 / 12.0,
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_seagrass_biomass_rejects_invalid_fraction(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_seagrass_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=10,
                carbon_fraction=1.5,
            )

    def test_seagrass_biomass_rejects_zero_area(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_seagrass_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=0,
                carbon_fraction=0.40,
            )

    def test_seagrass_annual_carbon_change(self):
        result = calculate_seagrass_annual_carbon_change(
            initial_carbon_stock=100,
            final_carbon_stock=120,
            initial_date=date(2024, 1, 1),
            final_date=date(2025, 1, 1),
        )

        self.assertEqual(result["ecosystem"], "Seagrass")
        self.assertAlmostEqual(
            result["carbon_stock_change_mg_c"], 20.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_seagrass_annual_change_rejects_invalid_dates(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_seagrass_annual_carbon_change(
                initial_carbon_stock=100,
                final_carbon_stock=120,
                initial_date=date(2025, 1, 1),
                final_date=date(2024, 1, 1),
            )


class SaltMarshCalculationTests(SimpleTestCase):

    def test_salt_marsh_soil_carbon(self):
        result = calculate_salt_marsh_soil_carbon(
            organic_carbon_percent=2.0,
            bulk_density_g_cm3=1.2,
            soil_depth_cm=30,
            area_ha=10,
        )

        self.assertEqual(result["ecosystem"], "Salt Marsh")
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_c"], 720.0
        )
        self.assertAlmostEqual(
            result["total_soil_carbon_stock_mg_co2e"], 2640.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])
        self.assertFalse(result["is_annual_sequestration"])

    def test_salt_marsh_biomass_carbon(self):
        result = calculate_salt_marsh_aboveground_biomass_carbon(
            dry_biomass_mg=100,
            area_ha=10,
            carbon_fraction=0.40,
        )

        self.assertEqual(result["ecosystem"], "Salt Marsh")
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c"], 40.0
        )
        self.assertAlmostEqual(
            result["biomass_carbon_stock_mg_c_per_ha"], 4.0
        )
        self.assertAlmostEqual(
            result["biomass_co2e_stock_mg"],
            40.0 * 44.0 / 12.0,
        )
        self.assertFalse(result["is_verified_carbon_credit"])
        self.assertFalse(result["is_annual_sequestration"])

    def test_salt_marsh_biomass_rejects_invalid_fraction(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_salt_marsh_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=10,
                carbon_fraction=1.5,
            )

    def test_salt_marsh_biomass_rejects_zero_area(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_salt_marsh_aboveground_biomass_carbon(
                dry_biomass_mg=100,
                area_ha=0,
                carbon_fraction=0.40,
            )

    def test_salt_marsh_annual_carbon_change(self):
        result = calculate_salt_marsh_annual_carbon_change(
            initial_carbon_stock=100,
            final_carbon_stock=120,
            initial_date=date(2024, 1, 1),
            final_date=date(2025, 1, 1),
        )

        self.assertEqual(result["ecosystem"], "Salt Marsh")
        self.assertAlmostEqual(
            result["carbon_stock_change_mg_c"], 20.0
        )
        self.assertFalse(result["is_verified_carbon_credit"])

    def test_salt_marsh_annual_change_rejects_invalid_dates(self):
        with self.assertRaises(CarbonCalculationError):
            calculate_salt_marsh_annual_carbon_change(
                initial_carbon_stock=100,
                final_carbon_stock=120,
                initial_date=date(2025, 1, 1),
                final_date=date(2024, 1, 1),
            )
