/**
 * One tax ledger per human. Pots created through the x402 service belong to the person behind the
 * calling agent, identified by their Self Agent ID nullifier (the same for every agent that person
 * registers). All of a person's pots are taxed on their COMBINED projected income, so the ₦800k
 * tax-free band and the lower bands are used once per person, not once per agent.
 */
import { getAddress, type Address } from "viem";
import { createPot, validatePotInput, type PotInput } from "./pots.js";
import type { Pot, State, Store } from "./store.js";
import type { Deductions } from "./tax/deductions.js";

export const LIMITS = {
  /** Agents one human may use with TaxPot (passed to SelfAgentVerifier.sybilLimit). */
  agentsPerHuman: 3,
  /** Income streams (pots) per human; one per agent. */
  streamsPerPerson: 3,
  /** Paid calls per human per rolling 24 hours, shared by all their agents. */
  callsPerDay: 20,
} as const;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface Stream {
  agentAddress: Address;
  agentId: string;
  potId: string;
  incomeNgn: number;
  createdAt: string;
  updatedAt: string;
}

export interface Person {
  /** Self Agent ID human nullifier, as a decimal string. */
  key: string;
  streams: Stream[];
  /** Timestamps of paid calls in the last 24 hours. */
  calls: string[];
  /** Deductions for this person, applied to their combined income. */
  deductions?: Deductions;
  createdAt: string;
}

/** Who is calling, as established by SelfAgentVerifier. */
export interface VerifiedCaller {
  nullifier: bigint;
  agentAddress: string;
  agentId: bigint;
}

export class LimitError extends Error {
  constructor(
    message: string,
    readonly code: 409 | 429,
  ) {
    super(message);
  }
}

export const people = (s: State): Person[] => (s.people ??= []);
export const findPerson = (s: State, key: string) => people(s).find((p) => p.key === key);

/** The income a pot's rate is computed from: the person's combined income, or the pot's own. */
export function rateIncomeNgn(s: State, pot: Pot): number {
  if (!pot.personKey) return pot.projectedIncomeNgn;
  const person = findPerson(s, pot.personKey);
  if (!person || person.streams.length === 0) return pot.projectedIncomeNgn;
  return person.streams.reduce((sum, x) => sum + x.incomeNgn, 0);
}

const recentCalls = (p: Person | undefined, now: number) =>
  (p?.calls ?? []).filter((t) => now - Date.parse(t) < DAY_MS);

/**
 * Checks input and the per-person limits WITHOUT changing anything, so a caller is refused
 * before it is asked to pay. Throws PotInputError (400) or LimitError (409/429).
 */
export function precheck(s: State, caller: VerifiedCaller, input: PotInput, now: number): void {
  const v = validatePotInput(input);
  const person = findPerson(s, caller.nullifier.toString());
  if (recentCalls(person, now).length >= LIMITS.callsPerDay) {
    throw new LimitError(`This person has used all ${LIMITS.callsPerDay} calls for the last 24 hours, across all their agents.`, 429);
  }
  const agent = getAddress(caller.agentAddress);
  const stream = person?.streams.find((x) => x.agentAddress === agent);
  if (stream) {
    const pot = s.pots.find((p) => p.id === stream.potId);
    if (pot && (pot.mainWallet !== v.main || pot.taxWallet !== v.tax)) {
      throw new LimitError("This agent already has a pot with different wallets. Wallets can't be changed through the API.", 409);
    }
  } else if ((person?.streams.length ?? 0) >= LIMITS.streamsPerPerson) {
    throw new LimitError(`This person already has ${LIMITS.streamsPerPerson} income streams (one per agent).`, 429);
  }
}

export interface SaveResult {
  pot: Pot;
  person: Person;
  created: boolean;
}

/**
 * Records a paid call: creates the agent's income stream and pot, or updates its income.
 * Call only after precheck() passed and payment was verified.
 */
export function saveMyTax(
  store: Store,
  caller: VerifiedCaller,
  input: PotInput,
  derive: (index: number) => Address,
  now: number,
): SaveResult {
  precheck(store.state, caller, input, now);
  const v = validatePotInput(input);
  const key = caller.nullifier.toString();
  const iso = new Date(now).toISOString();
  let person = findPerson(store.state, key);
  if (!person) {
    person = { key, streams: [], calls: [], createdAt: iso };
    people(store.state).push(person);
  }
  person.calls = [...recentCalls(person, now).map((t) => t), iso];

  const agent = getAddress(caller.agentAddress);
  let stream = person.streams.find((x) => x.agentAddress === agent);
  let pot: Pot;
  let created = false;
  if (stream) {
    pot = store.pot(stream.potId);
    stream.incomeNgn = v.income;
    stream.updatedAt = iso;
    pot.projectedIncomeNgn = v.income;
    store.save();
  } else {
    pot = createPot(store, input, derive); // saves
    pot.personKey = key;
    stream = { agentAddress: agent, agentId: caller.agentId.toString(), potId: pot.id, incomeNgn: v.income, createdAt: iso, updatedAt: iso };
    person.streams.push(stream);
    created = true;
    store.save();
  }
  return { pot, person, created };
}
