// client/settings.js — settings of the interface that the player will be able to change after the alpha (ui__kb, Interaction Principles). There is no settings screen yet: the values here are the ones in force.
export const SETTINGS = {
  /** How long a button such as Accept or Leave talks must be held, in milliseconds. */
  holdMs: { value: 800, min: 0, max: 3000, configurable: 'post-alpha' } }
export const setting = id => SETTINGS[id].value
/** The same in seconds, for texts. */
export const holdSeconds = () => setting('holdMs') / 1000
