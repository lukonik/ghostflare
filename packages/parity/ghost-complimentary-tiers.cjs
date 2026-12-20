// Ghost checks whether Stripe is configured before computing complimentary
// status changes. These operations only write local member and tier records.
// Stub provider readiness during those writes, with the Stripe client absent.
const { AsyncLocalStorage } = require("node:async_hooks");
const stripePath =
  require.resolve("/var/lib/ghost/current/core/server/services/stripe/stripe-api.js");
const repositoryPath =
  require.resolve("/var/lib/ghost/current/core/server/services/members/members-api/repositories/member-repository.js");

// Let Ghost boot its dependencies in order before attaching the provider fake.
const attach = setInterval(() => {
  const stripeModule = require.cache[stripePath];
  const repositoryModule = require.cache[repositoryPath];
  if (!stripeModule?.loaded || !repositoryModule?.loaded) return;
  clearInterval(attach);
  const StripeAPI = stripeModule.exports;
  const MemberRepository = repositoryModule.exports;
  const tierWrite = new AsyncLocalStorage();
  const readiness = Object.getOwnPropertyDescriptor(StripeAPI.prototype, "configured");
  Object.defineProperty(StripeAPI.prototype, "configured", {
    ...readiness,
    get() {
      if (tierWrite.getStore() && this._stripe === null) return true;
      return readiness.get.call(this);
    },
  });

  const update = MemberRepository.prototype.update;
  MemberRepository.prototype.update = function (data, options) {
    if (Array.isArray(data.products)) {
      return tierWrite.run(true, () => update.call(this, data, options));
    }
    return update.call(this, data, options);
  };
}, 10).unref();
