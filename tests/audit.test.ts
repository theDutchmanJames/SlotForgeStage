// 1.39.1: the checks for the faults found in the full audit (one block per fault, each fails without its fix).
let fails = 0;
const ok = (name: string, cond: boolean) => { console.log((cond ? 'ok   ' : 'FAIL ') + name); if (!cond) fails++; };

// ---- the rules of a custom image ----
{
  const W = require('../renderer/widgets.js'), rule = (v: string, op: string, value: string) => W.ruleHolds({ var: 'x', op, value }, { x: v });
  ok('a rule on a temperature compares the numbers ("30 °C" is more than 25)', rule('30 °C', '>', '25') && !rule('20 °C', '>', '25') && rule('30 °C', '=', '30'));
  ok('...a speed, a distance and a time penalty ("10 km/h" at least 10, "84 m" more than 50, "+2 s" more than 0)', rule('10 km/h', '>=', '10') && rule('84 m', '>', '50') && rule('+2 s', '>', '0') && !rule('+0 s', '>', '0'));
  ok('...a lap time of more than a minute ("1:05.123" less than 70)', rule('1:05.123', '<', '70') && !rule('1:05.123', '<', '60') && rule('59.5', '<', '60'));
  ok('...a name with an & or a < in it is compared as typed', rule('Tom &amp; Jerry', '=', 'Tom & Jerry') && rule('A &lt; B', '=', 'A < B') && !rule('Tom &amp; Jerry', '=', 'Tom'));
  ok('...a decimal comma in the rule works ("2,5")', rule('3', '>', '2,5') && rule('2.5', '=', '2,5'));
  ok('...two texts that start with a number are texts ("2 Fast" is not "2 Furious"), and text with "<" is never true', !rule('2 Fast', '=', '2 Furious') && rule('2 Fast', '=', '2 fast') && !rule('Alex', '<', '5'));
}

console.log(fails ? fails + ' AUDIT TESTS FAILED' : 'ALL AUDIT TESTS PASSED');
process.exit(fails ? 1 : 0);
