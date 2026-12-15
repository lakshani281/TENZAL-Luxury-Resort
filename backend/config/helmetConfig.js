/**
 * Shared Helmet Security Headers Configuration for TENZAL Luxury Resort
 *
 * Configures API-safe Content Security Policy and cross-origin resource policy
 * so mobile apps and web clients can consume JSON APIs while hardening headers.
 */

const helmetOptions = {
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
    },
  },
  crossOriginResourcePolicy: { policy: 'cross-origin' },
};

module.exports = { helmetOptions };
