/** Settings from the Settings tab. Nothing secret belongs there. */

function storeNames() {
  return ['Blinkit', 'Zepto', 'Swiggy Instamart', 'BigBasket', 'Flipkart Minutes'];
}

function settingDefinitions() {
  return [
    ['Office pincode', '', '6 digits. Prices are checked for this area.'],
    ['Office latitude', '', 'From Google Maps: right-click the office, click the two numbers.'],
    ['Office longitude', '', 'The second of those two numbers.'],
    ['Send email to', '', 'One or more addresses, separated by commas.'],
    ['Minimum split saving (Rs)', 50, 'Suggest two orders only if they save at least this much.'],
    ['Dry run', 'Yes', 'Yes = do everything except send messages.'],
    ['Most lookups per run', 150, 'The run stops if it would need more price lookups than this.'],
    ['Monthly budget (Rs)', 450, 'The run stops if the month would cost more than this.']
  ];
}

/** @param {Object} values Setting label -> cell value. */
function parseSettings(values) {
  var text = function (label) { return String(values[label] == null ? '' : values[label]).trim(); };
  var number = function (label, fallback) {
    var value = text(label) === '' ? NaN : Number(text(label));
    return isFinite(value) ? value : fallback;
  };
  return {
    pincode: text('Office pincode'),
    latitude: number('Office latitude', null),
    longitude: number('Office longitude', null),
    emailTo: text('Send email to').split(',').map(function (a) { return a.trim(); }).filter(Boolean),
    minSplitSaving: number('Minimum split saving (Rs)', 50),
    dryRun: text('Dry run').toLowerCase() !== 'no',
    maxLookups: number('Most lookups per run', 150),
    monthlyBudget: number('Monthly budget (Rs)', 450)
  };
}
