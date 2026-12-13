'use strict';

const STATES = Object.freeze(['potential', 'projected', 'contracted', 'due', 'invoiced', 'received']);
const TYPES = Object.freeze(['fixed', 'percentage', 'hybrid']);
const NEXT = Object.freeze({ potential: 'projected', projected: 'contracted', contracted: 'due', due: 'invoiced', invoiced: 'received' });

const cents = (value) => {
  if (!Number.isFinite(value) || value < 0) throw new TypeError('amount must be a non-negative number');
  return Math.round(value * 100);
};
const amount = (value) => Number((value / 100).toFixed(2));
const clone = (value) => JSON.parse(JSON.stringify(value));

function normalizeRule(rule = {}) {
  const type = rule.type || rule.kind || 'fixed';
  if (!TYPES.includes(type)) throw new RangeError(`unknown financial rule: ${type}`);
  const fixed = cents(rule.fixed ?? rule.fixedAmount ?? rule.amount ?? 0);
  const rate = Number(rule.rate ?? rule.percentage ?? rule.successFee ?? 0);
  if (!Number.isFinite(rate) || rate < 0 || rate > 100) throw new RangeError('percentage must be between 0 and 100');
  if (type === 'fixed' && fixed === 0) throw new RangeError('fixed rule requires an amount');
  if (type === 'percentage' && rate === 0) throw new RangeError('percentage rule requires a rate');
  return { type, fixedCents: fixed, rate };
}

function calculate(rule, base = 0) {
  const baseCents = cents(base);
  const fixed = rule.type === 'percentage' ? 0 : rule.fixedCents;
  const fee = rule.type === 'fixed' ? 0 : Math.round(baseCents * rule.rate / 100);
  return { fixedCents: fixed, percentageCents: fee, totalCents: fixed + fee };
}

function createMonitor() {
  const contracts = new Map();
  const operations = new Map();
  const once = (key, action) => {
    if (!key) return action();
    if (operations.has(key)) return clone(operations.get(key));
    const result = action(); operations.set(key, clone(result)); return result;
  };
  const get = (id) => {
    const contract = contracts.get(id);
    if (!contract) throw new Error(`contract not found: ${id}`);
    return contract;
  };
  return {
    createContract(input = {}) {
      if (!input.id) throw new TypeError('contract id is required');
      if (contracts.has(input.id)) throw new Error(`contract already exists: ${input.id}`);
      const rule = normalizeRule(input.rule || input);
      const contract = { id: String(input.id), name: input.name, state: input.state || 'potential', rule,
        base: input.base || 0, installments: [], receipts: [], receivedCents: 0 };
      if (!STATES.includes(contract.state)) throw new RangeError('invalid contract state');
      contracts.set(contract.id, contract); return clone(contract);
    },
    getContract(id) { return clone(get(id)); },
    calculate(id, base) { const c = get(id); const result = calculate(c.rule, base ?? c.base); return { ...result, total: amount(result.totalCents) }; },
    transition(id, state, options = {}) {
      return once(options.idempotencyKey, () => { const c = get(id); if (state !== NEXT[c.state] && state !== c.state) throw new Error(`invalid transition ${c.state} -> ${state}`); if (!STATES.includes(state)) throw new RangeError('invalid contract state'); c.state = state; return clone(c); });
    },
    addInstallment(id, input = {}, options = {}) {
      return once(options.idempotencyKey, () => { const c = get(id); const value = cents(input.amount); if (!input.id) throw new TypeError('installment id is required'); if (c.installments.some((x) => x.id === input.id)) throw new Error('installment already exists'); const i = { id: String(input.id), dueDate: input.dueDate, amountCents: value, receivedCents: 0, state: 'due' }; c.installments.push(i); return clone(i); });
    },
    recordReceipt(id, input = {}, options = {}) {
      return once(options.idempotencyKey, () => { const c = get(id); if (!input.id) throw new TypeError('receipt id is required'); if (c.receipts.some((x) => x.id === input.id)) throw new Error('receipt already exists'); const value = cents(input.amount); const i = input.installmentId && c.installments.find((x) => x.id === input.installmentId); if (input.installmentId && !i) throw new Error('installment not found'); if (i && i.receivedCents + value > i.amountCents) throw new RangeError('receipt exceeds installment'); const receipt = { id: String(input.id), installmentId: input.installmentId, amountCents: value, receivedAt: input.receivedAt || new Date().toISOString() }; c.receipts.push(receipt); c.receivedCents += value; if (i) { i.receivedCents += value; i.state = i.receivedCents === i.amountCents ? 'received' : 'invoiced'; } return clone(receipt); });
    },
    summary(id) { const c = get(id); const projected = calculate(c.rule, c.base).totalCents; const invoiced = c.installments.reduce((s, i) => s + i.amountCents, 0); return { id: c.id, state: c.state, potential: amount(projected), projected: amount(projected), contracted: c.state === 'contracted' || STATES.indexOf(c.state) > 2 ? amount(projected) : 0, invoiced: amount(invoiced), received: amount(c.receivedCents), outstanding: amount(Math.max(0, invoiced - c.receivedCents)) }; },
    list() { return [...contracts.values()].map(clone); }
  };
}

module.exports = { STATES, TYPES, createMonitor, normalizeRule, calculate, amount };
