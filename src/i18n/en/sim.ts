import type { viSim } from '../vi/sim';

/** The English catalogue (#134): every key of `vi`, no more (a type error otherwise). */
export const enSim: Record<keyof typeof viSim, string> = {
  'shop.opened': 'The shop is open!',
  'day.ended': 'Day {day} is over',
  'shop.expanded': 'The shop is bigger!',

  'policy.prepOnly': 'Change price or wage levels only during preparation',
  'policy.highPriceEnded': 'High price ended after {days, plural, one {# day} other {# days}}; prices are back to normal',
  'policy.highWageEnded': 'High wage ended after {days, plural, one {# day} other {# days}}; wages are back to normal',
  'price.prepOnly': 'Change item prices only during preparation',
  'price.offBand': '{item} costs {min:money} to {max:money}, in steps of {step:money}',

  'buy.noMoney': 'Not enough money for {name}',
  'tickets.short': '{n, plural, one {# Stamp} other {# Stamps}} short',
  'unlock.notAtLevel': '{name} is not unlocked at this shop level',

  'restock.short': '{short:money} short to restock {names}',
  'stock.outWalkout': 'Out of ingredients for {item}; a customer left',
  'order.notReady': '{item} is not ready yet',

  'menu.newItem': 'New item: {item} is on the Menu',
  'menu.needsTool': 'Needs {tool}',
  'upgrade.maxLevel': '{name} is at max level',
  'upgrade.needsFirst': 'Needs {need} before {name}',
  'decor.cannotRemove': '{name} cannot be removed',
  'decor.noneToRemove': 'No {name} to remove',
  'decor.removed': 'Removed {name}; level {level} left',

  'uniform.unknown': 'No such uniform',
  'uniform.atLevel': '{name} unlocks at shop level {level}',

  'campaign.prepOnly': 'Run marketing only before opening',
  'campaign.running': '{name} is already running',
  'campaign.noMoney': 'Not enough money to run {name}',

  'debt.overLimit': 'The shop is past its debt limit!',
  'debt.negative': 'The shop is in the red',

  'staff.full': 'At most {cap} staff',
  'staff.hired': 'Hired {name}',
  'staff.left': '{name} left the job',
  'train.notFound': 'Staff member not found',
  'train.maxLevel': '{name} is at max level',
  'train.prepOnly': 'Train staff only during preparation',
  'train.needExp': '{name} needs more experience for level {level}',
  'train.noMoney': 'Not enough money for training',
  'train.needTickets': 'Needs {tickets, plural, one {# Stamp} other {# Stamps}} to train to level {level}',

  'style.unknown': 'No such style',
  'style.owned': 'You already own {name}',
  'style.notOwned': '{name} is not bought yet',
  'style.locked': '{name} unlocks with a weekly challenge',
  'style.notOnSale': '{name} is on sale from week {week}',

  'gift.sandbox': 'Free play has no daily gift',
  'gift.badDate': 'Invalid date; no gift',
  'gift.claimedToday': 'Gift already claimed today',
  'gift.clockBack': 'The device date went back; no gift',

  'week.reward': 'Week reward, {cups, plural, one {# cup} other {# cups}}: +{amount:money}',

  'event.kolHappy': 'The influencer is happy: day score +{stars} stars',
  'event.kolWaited': 'The influencer waited too long: day score -{stars} stars',
  'event.inspectionClean': 'Hygiene check: the shop is clean, +{tickets, plural, one {# Stamp} other {# Stamps}}',
  'event.inspectionDirty': 'Hygiene check: {dirty, plural, one {# dirty table} other {# dirty tables}}, day score -{stars} stars',
  'event.groupNoDrink': 'Turn on a drink first to take the group',
  'event.groupNoStock': 'Not enough ingredients for {cups} cups of {item}',
  'event.groupAccepted': 'Group booked: {prepaid:money} paid in advance',
  'event.groupLeft': '{left, plural, one {# group guest} other {# group guests}} could not get in: refunded with a penalty, {refund:money}',
  'event.stallNoMoney': 'Not enough money for the fair stall ({fee:money})',
  'event.stallNoDrink': 'Turn on a drink first to sell at the fair stall',
  'event.stallNoWorker': 'The fair stall needs a staff member',
  'event.stallAccepted': '{name} ({role}) works the fair stall all day',
  'event.stallOut': 'The fair stall ran out of {item} and stopped selling it',
  'event.bulkLeftover': '{qty} {unit} of the {name} lot is left over and thrown away',
  'event.bulkNoItem': 'No menu item uses an ingredient yet',
  'event.powerCutSoon': 'Power cut at {at:clock}; the machines stop for {minutes} minutes',
  'event.powerCut': 'Power cut: the machines stop until {until:clock}',
  'event.powerBack': 'Power is back; the machines run again',
};
