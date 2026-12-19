import { assert, count, read, finish } from './guard-lib.mjs';

const shell = read('user/account-shell.js');
const personal = read('user/personal-data.js');
const presentation = read('core/profile/card-presentation.js');

assert(count(shell, "accountControl('profile', 'Профиль'") === 1, 'Profile menu entry must exist exactly once');
assert(read('user/app.js').includes("initial.tab || 'home'"), 'H menu must be the default User root');
assert(!shell.includes('v2CardDeck'), 'User H menu must not keep the old card deck');
assert(count(shell, 'function renderGlobalProfile(') === 1, 'Profile renderer must have one owner');
assert(count(shell, 'const ACCOUNT_PROFILE_CARD_APPEARANCE') === 1, 'Profile summary appearance must have one owner');
assert(shell.includes("data: 'data-account-profile-card'"), 'Approved profile card entry is missing');
assert(shell.includes('openAccountPersonalDataZ(root, state'), 'Profile card must open the canonical personal-data editor');
assert(count(shell, 'function profileSummary(') === 1, 'Profile summary must not be duplicated');

assert(count(personal, 'export function openAccountPersonalDataZ') === 1, 'Personal-data editor must have one owner');
assert(personal.includes('openSharedPersonalDataEditor({'), 'Personal data must use the shared editor');
assert(personal.includes('setSharedActionVisible(saveActions, dirty)'), 'Profile save action must appear only for changed data');
assert(personal.includes('setSharedActionVisible(saveActions, false)'), 'Pristine profile action must be visually hidden without resizing the scroll surface');
assert(personal.includes('updateGlobalAccount(payload)'), 'Profile data must save through Account');
assert(personal.includes('changeAccountEmail(requestedEmail)'), 'Email change must keep verification flow');

assert(count(presentation, 'export function profileCardAppearance') === 1, 'Profile card appearance must have one owner');
assert(presentation.includes('return hasConfiguredEntityCardAppearance(value)'),
  'Professional 9x3 appearances must not be mistaken for missing legacy row-only cards');
const publishedCardSelector = shell.match(/function professionalContactCard\(card = null\) \{([\s\S]*?)\n\}/)?.[1] || '';
assert(publishedCardSelector.includes('? card.appearance : { lines: [] }') &&
  publishedCardSelector.includes('Array.isArray(card?.fields) ? card.fields : []') &&
  publishedCardSelector.includes("String(card?.photo ?? '')") &&
  !/hasConfiguredEntityCardAppearance|source\.appearance|fallback/.test(publishedCardSelector),
  'User must preserve the published Professional card, including a deliberately blank appearance or photo');
assert(!/CONTACT_PROGRAM_CARD_APPEARANCE|profileCardAppearance\(profile\)|workplaceCardAppearance\(workplace\)/.test(shell),
  'User must not replace a published card with a local template');
assert(presentation.includes("{row:7,field:'name',zone:'full',align:'left',size:'l',bold:true}"), 'Approved profile name row changed');
assert(presentation.includes("{row:9,field:'phone',zone:'full',align:'left',size:'m'}"), 'Approved profile phone row changed');

finish('Profile');
