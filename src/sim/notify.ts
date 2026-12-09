import { formatMessage, type Message, type MessageParams, type ParamsArg } from '../i18n/format';
import type { MessageKey } from '../i18n/vi';
import type { GameState, NotifyLevel } from './types';

/**
 * The one place in src/sim that pushes 'notify' events (#134; a lint test in
 * tests/i18n keeps it so). The sim sends a catalogue key and its values; the
 * UI turns them into text in the player's language with t().
 */

export type { Message, MessageParams };

/** A catalogue message; `params` must name exactly the placeholders of the key's string (a type error otherwise). */
export function msg<K extends MessageKey>(key: K, ...[params]: ParamsArg<K>): Message {
  return params ? { key, params } : { key };
}

/**
 * The Vietnamese text of a message: the event's `text`, and the string the
 * older reason functions (canTrain, styleBlockedReason…) still return, until
 * the UI reads keys everywhere.
 */
export function messageText(m: Message): string {
  return formatMessage('vi', m.key, m.params);
}

/** messageText, keeping null. */
export function reasonText(m: Message | null): string | null {
  return m ? messageText(m) : null;
}

export function notify(state: GameState, level: NotifyLevel, m: Message): void {
  state.events.push(m.params ? { type: 'notify', level, key: m.key, params: m.params, text: messageText(m) } : { type: 'notify', level, key: m.key, text: messageText(m) });
}
