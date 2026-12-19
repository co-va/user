import { datePicker } from '../ui/calendar/index.js';
import { colorPicker } from '../ui/colors/index.js';
import { timePicker } from '../ui/time/index.js';

// Professional's color/date 1:2 row and two equal time selectors.
export function overviewEventScheduleFields({ color, date, from, to }, { allowEmpty = false } = {}) {
  return `<div class="user-event-professional-schedule">
    ${colorPicker({ name: 'color', value: color, compact: true })}
    ${datePicker({ label: 'Дата', hideLabel: true, placeholder: 'Дата', name: 'date', value: date,
      required: !allowEmpty, allowClear: allowEmpty, modalSurface: 'app' })}
  </div>
  <div class="time-range-fields">
    ${timePicker({ label: 'С', name: 'from', value: from, minuteStep: 1, selector: true, allowEmpty })}
    ${timePicker({ label: 'До', name: 'to', value: to, minuteStep: 1, selector: true, allowEmpty })}
  </div>`;
}
