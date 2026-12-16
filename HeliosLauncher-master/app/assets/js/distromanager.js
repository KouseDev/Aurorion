const { HeliosDistribution } = require('helios-core/common')
const ConfigManager = require('./configmanager')
const config = require('../../aurorion-config.json')

// Bundle the server metadata. Never fall back to the Helios demo server.
let distribution
const api = {
    async getDistribution() {
        if (!distribution) {
            distribution = new HeliosDistribution({
                version: '1.0.0',
                rss: '',
                servers: [config.server]
            }, this.commonDir || ConfigManager.getCommonDirectory(),
            this.instanceDir || ConfigManager.getInstanceDirectory())
        }
        return distribution
    },
    async refreshDistributionOrFallback() {
        distribution = undefined
        return this.getDistribution()
    },
    isDevMode() { return false },
    toggleDevMode() { /* No remote development distribution. */ }
}

exports.DistroAPI = api
