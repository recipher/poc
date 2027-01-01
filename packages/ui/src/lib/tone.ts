/**
 * What a state says about itself, whoever is looking and in whichever App.
 * Choose by these, and give a state the same Tone everywhere:
 *
 * - `neutral`: nothing to notice. Not begun, an ordinary standing state such
 *   as Active, or an ending that's nobody's fault.
 * - `progress`: under way, or waiting its turn.
 * - `success`: reached the result it was meant to. Not for standing states.
 * - `warning`: not wrong yet, but someone should look.
 * - `critical`: wrong now, or refused.
 *
 * A kind, marker or plain fact (Default, Employer of record) has no Tone.
 */
export type Tone = "neutral" | "progress" | "success" | "warning" | "critical";
