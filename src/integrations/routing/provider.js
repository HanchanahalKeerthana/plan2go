'use strict';
// ROUTING PROVIDER SLOT. Pick the implementation with ROUTING_PROVIDER in .env.
// To add another provider, create a module that exports { name, geocode(text), route(points) }
// (see README.md) and register it below. Nothing else in the application needs to change.
const env = require('../../config/env');

const providers = {
  openrouteservice: () => require('./openrouteservice')
};

const load = providers[env.routing.provider] || providers.openrouteservice;
module.exports = load();
