const { buildModule } = require("@nomicfoundation/hardhat-ignition/modules");

module.exports = buildModule("BlueCarbonRegistryModule", (m) => {
  const registry = m.contract("BlueCarbonRegistry");

  return { registry };
});
