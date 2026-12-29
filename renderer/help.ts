// Help article content (SlotForge Stage: written for drag racing). HelpView supplies navigation, search and learning examples.
// Stable article ids keep all existing subjects addressable. Keep an article under 1400 letters and use the names of the screens (tests/help-current).
const Help = (() => {
  // Mixed-topic folders intentionally stay neutral rather than pretending to be one system.
  const SYSTEM_TONE = {};

  const WELCOME = `<section class="help-welcome">
    <h3 tabindex="-1">Your first race, step by step</h3>
    <p class="help-lead">From an empty app to a timed pair. The setup guide on Home does the same for you.</p>
    <div class="help-plain"><b>In plain words</b><p>Tell the app which strip you have, who races and with what, then make a race setup and start. Without hardware the virtual strip runs simulated cars.</p></div>
    <ol class="help-steps">
      <li><div><b>Add your strip</b><small>Database › Drag strips. Choose the scale and the distance; the app says where the beams go.</small></div></li>
      <li><div><b>Add racers and cars</b><small>Database › Racers and Cars. A name is enough to begin.</small></div></li>
      <li><div><b>Create a race setup</b><small>Race Setup. Choose the kind of session, the strip and a rule profile.</small></div></li>
      <li><div><b>Start a pair</b><small>Home. Choose the setup and the entrants, then Start.</small></div></li>
    </ol>
    <details class="help-more"><summary>Can I try it without timing hardware?</summary><p>Yes. In App Settings › Timing Hardware choose the <b>virtual strip</b>: two simulated cars stage and run by themselves. Or choose <b>No hardware</b>: the tree on the screen with two keys, times you type in, or a judge at the finish.</p></details>
  </section>`;

  // [group heading, [folders]]; a folder is { id, title, note, body }
  const SECTIONS: [string, SF.HelpFolder[]][] = [
    [
      'Your race night',
      [
        {
          id: 'home',
          title: 'The Home tab',
          note: 'The next pair, who races, and everything you want to see before you start',
          body: `<ul><li>The big card starts a session. Choose the <b>race setup</b>; the session, the strip, the class and the tree follow from it. The two seats are the first pair: <b>Change racer</b>, <b>Browse cars</b>, and the dial-in in bracket racing.</li>
            <li><b>Entrants</b> are all who race. Drag them to another place, take one out with ✕, or add more with <b>Add entrants</b>. The program makes the pairs.</li>
            <li>The check on the card says what is missing. Red stops the start; amber is good to know, such as timing that is not connected or a tyre set near the end of its life.</li>
            <li>Under it are the cards: record to beat, on deck, dial-in board, lane advantage, last event, personal bests, weather and tyres. <b>Customize</b> adds others, changes their order and makes them wider.</li>
            <li>While a race is open the card shows the next pair and <b>To the race</b>. A race that was interrupted can be continued or deleted.</li></ul>`
        },
        {
          id: 'setups',
          title: 'Race Setup',
          note: 'One sheet per kind of evening: the session, the event, the rules, the screens',
          body: `<ul><li>A race setup keeps everything of a session, so you choose one on Home and start. <b>The session</b> holds the kind of session and the strip.</li>
            <li><b>Event</b> holds the qualifying sessions, the size of the field, the ladder and best of how many. Only what your kind of session uses is shown.</li>
            <li><b>Rules and classes</b>: the rule profile, and the classes that may race. Every rule that clubs differ on, also the dial-in rule and breakout, is in the rule profile.</li>
            <li><b>Screen and sound</b> chooses the race screen, the second display and the audio set. <b>Series, tyres and weather</b> chooses a series to score for, and what is shown as tyres and weather.</li>
            <li><b>Copy</b> makes an independent copy. The line on top says the whole session in one sentence.</li></ul>`
        },
        {
          id: 'types',
          title: 'Kinds of session',
          note: 'Test & Tune, qualifying, ladder, bracket, match race and more',
          body: `<ul><li><b>Test &amp; Tune</b>: pairs run in turn and swap lanes. No winner is kept; every pass is in the logbook.</li>
            <li><b>Qualifying</b> sets the order for the ladder: the best ET of the sessions, unless the rule profile orders it another way. A red light still counts; a deslot or a disqualification does not. <b>Ladder</b> is qualifying (when you want it) and eliminations to one winner.</li>
            <li><b>Bracket race</b>: every car races its own dial-in. The slower car gets its green first by the difference, so two very different cars can meet.</li>
            <li><b>Match race</b>: two racers, best of so many, lanes swap. <b>King of the Hill</b>: the winner stays, the next one comes up.</li>
            <li>A class can race on an <b>index</b>: heads-up, but quicker than the index is a breakout. In bracket and index races breakouts count, unless the rule profile you chose has them off.</li></ul>`
        },
        {
          id: 'events',
          title: 'Event pages',
          note: 'The program, entries, qualifying, ladder and bracket of an event',
          body: `<ul><li><b>Race Setup › Events</b> keeps the events you plan and the ones you ran. Plan one with a date, a strip and a race setup.</li>
            <li><b>Program</b>: the steps of the evening. <b>Entries</b>: who comes, with which car, in which class; check them in, and tick tech when the car is approved.</li>
            <li><b>Qualifying</b> shows the order and who is in. <b>Ladder</b> shows the tree of pairs; before the first round you can change seeds and lanes. <b>Bracket</b> lists the dial-ins and how close every car ran to them.</li>
            <li><b>Start the event</b> opens the race window with the entries that are checked in. After the event the same pages show what happened.</li></ul>`
        },
        {
          id: 'ladders',
          title: 'Ladders, byes and lane choice',
          note: 'Who meets who, and who may choose the lane',
          body: `<ul><li>A ladder pairs the best qualifier with the weakest: 1 against 8, 2 against 7. The two best can only meet in the final.</li>
            <li>A ladder has room for 4, 8, 16 or 32 racers. With fewer, the best qualifiers have a <b>bye run</b> in the first round: with 7 racers one, with 6 two, with 5 three. A bye car runs alone, and the rule profile says if it must stage and take the tree.</li>
            <li><b>Lane choice</b> goes to the better qualifier in the first round and to the lower ET of the last round after that, unless the rule profile says otherwise.</li>
            <li><b>Race Setup › Ladder templates</b> keeps your own shapes: the size of the field, how the seeds are placed, and best of how many per round.</li></ul>`
        },
        {
          id: 'ruleprofiles',
          title: 'Rule profiles',
          note: 'The rules of a drag race: tree, staging, fouls and who wins',
          body: `<ul><li>Make them in <b>Race Setup › Rule Profiles</b>. A race setup chooses one; a setup that chooses none races the <b>standard rules</b>.</li>
            <li><b>Start from a ready-made profile</b> (Home practice, Heads-up Pro tree, Sportsman bracket, Club index, Proxy test, Race Haven 1/24, Match race) or copy one, then change what your club does differently.</li>
            <li>The first sections are <b>Tree, Staging, Timing, Fouls, Winner &amp; ties</b>; the rest (<b>Lane choice &amp; byes, Power policy, Points</b>) is there only if you need it.</li>
            <li><b>In plain words</b> says the whole profile as sentences and follows every change.</li>
            <li>An event keeps the rules it was run with. Changing the profile later does not change an old result.</li></ul>`
        },
        {
          id: 'tree',
          title: 'The Christmas tree',
          note: 'Staging lights, Pro tree, Full tree, green and red',
          body: `<ul><li>The two small rows on top are <b>prestage</b> and <b>stage</b>: they burn when the front of the car blocks those beams. Both cars staged: the tree may start.</li>
            <li><b>Pro tree</b>: the three ambers come on together, green follows 0.4 s later. <b>Full tree</b>: the ambers come one by one, 0.5 s apart, then green. The times are in the rule profile.</li>
            <li><b>Red</b> means the car left before its green. A reaction time of −0.012 is 12 thousandths too early.</li>
            <li>In a bracket race each side has its own green: the car with the slower dial-in goes first.</li>
            <li>Who starts the tree is a rule: the race director (<b>Arm tree</b>), by itself when both are staged, or a countdown.</li></ul>`
        },
        {
          id: 'winner',
          title: 'Who wins, and why',
          note: 'Holeshot, red light, breakout, deslot',
          body: `<ul><li>The first car at the finish wins, so the reaction time counts. <b>Package</b> is reaction time plus ET: the lower package is there first.</li>
            <li>A <b>holeshot win</b>: the slower ET wins on the better light. <b>Margin of victory</b> is the time between the two cars at the finish.</li>
            <li>A <b>red light</b> loses. Both red: the rule profile says who, as a standard the first to leave.</li>
            <li><b>Breakout</b>: quicker than your own dial-in or index loses. Both under it: the smaller breakout wins. Bracket and index races count it as a standard; a rule profile of your own can switch it off.</li>
            <li>A car that leaves its slot before the finish has a <b>deslot</b> and loses the pair; after the finish it does not count. Which foul is worse is in the rule profile.</li></ul>`
        },
        {
          id: 'classes',
          title: 'Classes and index',
          note: 'Groups of cars that race and hold records together',
          body: `<ul><li><b>Race Setup › Classes &amp; Index</b>: a name, a colour, the minimum weight and, for index racing, the index ET.</li>
            <li>Give every car its class in Database › Cars. A race setup says which classes may race; records are kept per class and strip.</li>
            <li>A car lighter than the minimum of its class is pointed out on Home. It is a warning: the race director decides.</li></ul>`
        },
        {
          id: 'series',
          title: 'Series',
          note: 'Several events, one table',
          body: `<ul><li><b>Race Setup › Series</b>: a name, and how many of the best events count. Choose the series in the race setup or the event.</li>
            <li>The points come from the rule profile: rounds won, qualifying, a record and taking part. Only events with qualifying or a ladder count; a Test &amp; Tune evening gives no points.</li>
            <li>The table shows every event as a column. The worst ones are dropped when only the best so many count.</li>
            <li>When an event is over and saved, the result screens show the points of the evening and the place in the series. They are the same as in the table.</li></ul>`
        },
        {
          id: 'racingrules',
          title: 'Racing Rules',
          note: 'Your club’s rules, written once, shown everywhere',
          body: `<ul><li><b>Racing Rules</b> is a tab of its own: one text for the whole club, such as your code of conduct or how a deslot is put back.</li>
            <li>Write with a little formatting: headings, bold, colours, highlights, lists and alignment. It is saved as you type.</li>
            <li>The rules show on the <b>Racing rules</b> tile of the Live Race tab, and on phones and tablets.</li>
            <li><b>Export to PDF</b> makes a page to print or hang by the strip.</li></ul>`
        }
      ]
    ],
    [
      'Strip, garage and records',
      [
        {
          id: 'database',
          title: 'Drag strips',
          note: 'Scale, distance and where the beams are',
          body: `<ul><li><b>Database › Drag strips</b>. Choose the scale and the timed distance; the app works out where the beams go: 1/8 mile is 660 scale ft, in 1/24 that is 8.38 m (27.50 ft), in HO 3.14 m.</li>
            <li>Is a beam in another place on your strip? Type where it is, in mm from the stage beam, per lane when they differ. <b>Speed is worked out from these places</b>, so measure the speed trap and the finish well.</li>
            <li>Only stage and finish are needed. A strip without a 60 ft beam has no 60 ft time on its slips.</li>
            <li>The drawing shows the staging area and the shutdown too, and says how much straight you need.</li></ul>`
        },
        {
          id: 'beamcheck',
          title: 'Beam Check',
          note: 'Is every beam on the right pin, in the right order?',
          body: `<ul><li>Open <b>Database › Beam Check</b> or <b>Test the beams</b>. Roll a car by hand down one lane, from behind the prestage beam to past the finish. Every beam lights green in the order the car meets it.</li>
            <li>Two beams in the wrong order, or a beam of the other lane: the page says which, and swaps them for you when a SlotForge Stage board is connected.</li>
            <li>A beam that stays dark: look at the sensor, its cable and its pin. After the lanes come the tree bulbs, the lane power and the win lights.</li>
            <li>Nothing of this is saved as a pass.</li></ul>`
        },
        {
          id: 'garage',
          title: 'Cars and racers',
          note: 'Your garage, and who drives',
          body: `<ul><li>A car has all its parts, gearing, weight and pictures, and for drag racing a <b>class</b>, a <b>dial-in</b>, a <b>target ET</b> and its <b>tyre sets</b>. Only the name is needed to begin.</li>
            <li>Open a car for its logbook: best ET, average, reaction time, consistency, every pass, and the advice for the dial-in. The service counter counts passes.</li>
            <li><b>Tyre sets</b>: the compound, when it was mounted, and its passes. Choose <b>Mount</b> to change sets; the passes of a car count for the set that is on it.</li>
            <li>A racer has a portrait, a callsign and a number, and a racer card with wins, best light and the car that is used most. The voice uses the callsign when you ask for that.</li></ul>`
        },
        {
          id: 'teams',
          title: 'Teams',
          note: 'Racers who belong together',
          body: `<ul><li><b>Database › Teams</b>: a name, a colour, a logo and its racers. The team shows beside its racers and in the filters of the Record Book and the statistics.</li></ul>`
        },
        {
          id: 'recordbook',
          title: 'Record Book',
          note: 'Events, passes, time slips and records',
          body: `<ul><li><b>Events</b>: the winner, the standings with best ET, reaction time, speed and wins, the ladder, and every pair with its slip. A run that was done again is marked <b>not counted</b>.</li>
            <li><b>Records</b>: per strip and class, the ET and the speed. A record counts when the same car backs it up <b>within 2 %</b> at the same event; until then it waits for its backup. The rule profile can change the 2 %.</li>
            <li><b>Passes</b>: every pass, with filters for racer, car, strip and class. Click one for the time slip; print it or save it as a PDF.</li>
            <li>Passes of the virtual strip carry the name of that source. Delete an event you only made to try the app.</li></ul>`
        },
        {
          id: 'timeslip',
          title: 'Reading a time slip',
          note: 'R/T, 60 ft, 330 ft, ET, speed, package',
          body: `<ul><li><b>R/T</b>: from the green to the moment the car leaves the stage beam. It is not part of the ET.</li>
            <li><b>60 ft</b> and <b>330 ft</b>: the time from leaving the stage beam to those beams. The 60 ft time tells how well the car launched.</li>
            <li><b>ET</b>: from the stage beam to the finish. <b>Speed</b>: the average over the speed trap, the last 66 scale feet. <b>Scale speed</b> is that times the scale.</li>
            <li><b>Dial-in</b> and <b>On dial</b>: how far the ET was from it; a minus sign, in red, is a breakout. <b>Package</b>: R/T plus ET.</li>
            <li>Purple is the better of the two lanes. The green light is the winner, with the margin.</li></ul>`
        },
        {
          id: 'statistics',
          title: 'Statistics',
          note: 'Consistency, lanes, tyres and head to head',
          body: `<ul><li>Choose a car, a racer or a strip and a period. Only clean passes count for averages and consistency: no fouls, no reruns.</li>
            <li><b>Consistency</b> is how far the ETs lie apart (the standard deviation); a small number wins bracket races. The chart shows every ET in order.</li>
            <li><b>Lane advantage</b> compares the lanes with the cars that ran in both, so a fast car does not make a lane look quick.</li>
            <li><b>Head to head</b>: how often two racers met, and who won. <b>Tyres and track</b>: the ET against the passes on a set and against the track temperature you typed in.</li></ul>`
        },
        {
          id: 'dialin',
          title: 'Choosing a dial-in',
          note: 'What the advice is made from',
          body: `<ul><li>The advice is the average of the last three clean passes of the car on this strip, to a thousandth. It is on Home, on the car and in the race window.</li>
            <li>With enough passes at different track temperatures the app sees what a degree does to this car, and moves the advice for the temperature you typed in, at most 1 %.</li>
            <li>It is advice. <b>The racer sets the dial-in</b>, and nothing changes a dial-in or a time by itself. A little slower than your average is safer: a breakout loses.</li>
            <li>App Settings › Calculations works out a dial-in from ETs you type, and the handicap between two cars.</li></ul>`
        },
        {
          id: 'tyres',
          title: 'Tyres',
          note: 'Sets, passes and simulated life: to look at, never in the times',
          body: `<ul><li>Every car can have several <b>tyre sets</b>. The app counts the passes on the set that is mounted.</li>
            <li>A <b>tyre system</b> (Race Setup › Tyre systems) says how many passes a compound lasts. Home and the logbook then show the life of a set as a gauge, and say so when it is nearly used up.</li>
            <li><b>The life of a tyre is simulated.</b> It never changes a time, a win or a breakout. Look at your own ETs to see when a set goes off.</li>
            <li>Burnouts are judged by eye. If your club asks for one, the race director uses the foul buttons.</li></ul>`
        },
        {
          id: 'weather',
          title: 'Track and weather',
          note: 'Conditions you type in, and a simulated evening',
          body: `<ul><li>Type the track and air temperature, the humidity and the prep on Home or in the race window. There is no sensor. They are kept with every pass and shown on the time slip.</li>
            <li>A <b>Track &amp; weather</b> preset (Race Setup) is a simulated evening: how the track cools, how it rubbers in with every pass, and when it was prepped. It is shown on Home and on screens that ask for it.</li>
            <li><b>Neither changes a time or a result.</b> They are for the story of the evening and for the dial-in advice.</li>
            <li>A preset can have a <b>rain delay</b>. That is the one part that does something: the next pair cannot be called until it is over, on Home and in the race window. A pair on the strip finishes normally. <b>Go on anyway</b> skips the delay.</li></ul>`
        },
        {
          id: 'find',
          title: 'Find (Ctrl K)',
          note: 'Every racer, car, strip, event, setting and Help topic',
          body: `<ul><li>Press <b>Ctrl K</b> on any page, or <b>Find</b> in the menu. Type a few letters: <b>clb</b> finds Clubhouse Strip, and one wrong letter still finds it.</li>
            <li>The best match comes first, with what belongs to it: the events on a strip, the team and events of a racer. The chips show one kind (Racers, Events, Help…).</li>
            <li>On the right: a preview with figures and the actions. <b>Enter</b> does the first, <b>Tab</b> picks another (<b>Its races</b>, <b>Race with it: Home</b>, <b>The standings</b>).</li>
            <li>With nothing typed: <b>Recent</b> and <b>Do</b> (Start the race, Back up now, Add a racer…). Type <b>&gt;</b> to see only the things to do.</li>
            <li>Help for the page you are on: the <b>?</b> beside its title, or <b>F1</b>, opens its article beside the page.</li></ul>`
        }
      ]
    ],
    [
      'Racing, screens and sound',
      [
        {
          id: 'start',
          title: 'Starting a race',
          note: 'From Home to the first pair',
          body: `<ul><li>Choose the race setup, check the first pair and press <b>Start</b>. The race window opens with the pair that is next.</li>
            <li><b>Call pair</b> (C) calls the racers. They prestage, then stage; the lights on the screen follow the beams. <b>Arm tree</b> (Space) starts the tree, or it starts by itself: that is in the rule profile.</li>
            <li>After the finish you see the time slip. <b>Accept</b> (Enter) keeps the run, <b>Next pair</b> (N) goes on.</li>
            <li><b>Swap lanes</b> (S, next to Next pairs, and on the Race Director page) puts the two racers of the next pair in the other lane. It is for that pair only, also when it runs again, and it works before the pair is called.</li>
            <li>A mistake found after saving: open the event (Race Setup › Events), click the run and choose <b>Correct the result</b>. You can change a foul and the winner, never a time. The order, the points and the records follow. The winner of an earlier round stays as it is once the next round was run.</li>
            <li>The <b>shot clock</b> says how long a racer has to stage. Each racer can have one <b>repair pause</b> per pair, before the tree starts: press Repair pause at that racer in the race director's bar. The clock waits. The pause ends by itself after the time in the rule profile, or when you press Continue.</li>
            <li>A crash of the computer does not lose the evening: Home offers to continue the race.</li></ul>`
        },
        {
          id: 'screen',
          title: 'The race window',
          note: 'The pair, the buttons, the runs and the order of the evening',
          body: `<ul><li>On top: the pair, their staging lights and the step of the program. Under it a card per lane with this run and the best of today.</li>
            <li>The keys: <b>C</b> call, <b>Space</b> tree, <b>Enter</b> accept, <b>R</b> run again, <b>N</b> next, <b>S</b> swap the lanes of the next pair, <b>F</b> foul, <b>Esc</b> abort, <b>U</b> undo, <b>G</b> continue after a stop or a call. <b>D</b> then 1 or 2 is a deslot; <b>Shift</b> 1/2 a red light; <b>Ctrl</b> 1/2 a breakout.</li>
            <li>The tabs below show the runs, the qualifying order, the ladder or the standings.</li>
            <li><b>Finish and save results</b> closes the session. Before that nothing is in the Record Book, but every run is kept for recovery.</li></ul>`
        },
        {
          id: 'director',
          title: 'Race Director',
          note: 'Fouls, reruns and the last word',
          body: `<ul><li>The race director has the last word. After a run you can change who won, give a foul or take one away, and the slip says it was the director.</li>
            <li><b>Run again</b> keeps the first run in the list, marked not counted. Use it for a wrong start, a beam that failed or a car that was in the way.</li>
            <li><b>Abort</b> (Esc) stops the run at once and switches the power of both lanes off, when a board switches it. The next call of a pair switches it the way the rule profile says.</li>
            <li><b>App Settings › Race Director</b> sets the page a phone or tablet shows. It asks for the password you set there.</li></ul>`
        },
        {
          id: 'live',
          title: 'Live Race',
          note: 'The race on a TV, a tablet or a phone',
          body: `<ul><li>The <b>Live Race</b> button opens the pages for the public: the race screen, the results, a racer’s figures, the database to look at, and your racing rules.</li>
            <li><b>Open on a second screen</b> puts them in a window for a TV; <b>Full screen</b> fills it. Until a race starts it shows Home for the audience.</li>
            <li>Only the Race Director page changes anything. Other devices need the password for it.</li></ul>`
        },
        {
          id: 'widgetworkshop',
          title: 'Widget Workshop',
          note: 'Where a widget is used, Add to a layout, Simple or Canvas, Play a race',
          body: `<ul><li>The Widget Builder shows every widget as a card on a race screen, with <b>Used in</b>: the layouts that have it.</li>
            <li><b>Add to a layout…</b> puts the widget on a layout you choose (at the top left; a per-racer widget on the next lane that does not have it yet). Move it in the Layout Editor.</li>
            <li>When you save a widget that layouts use, it asks to <b>update</b> them: their copies take the new content and keep their place and size. Choose <b>Keep their copies</b> to leave them as they are.</li>
            <li><b>Simple / Canvas</b> beside Save: a simple text widget becomes a canvas with one text block, and a canvas with one text block becomes simple again.</li>
            <li><b>Play a race</b> lets the sample values move like a real race: the tree, reaction times and ETs.</li>
            <li>A picture rule can have more conditions with <b>+ and…</b>: all of them must hold (a trophy when the position is 1 and the ET is under 1.1 s).</li></ul>`
        },
        {
          id: 'widgetcomposer',
          title: 'Widget Builder',
          note: 'Content blocks, live preview and conditional states',
          body: `<ul><li>Choose <b>New canvas widget</b> to start blank. The Starting point menu offers the ready-made templates. Choose one lane or the whole race.</li>
            <li>Add values, text, pictures, icons, progress bars, rings, gauges or standard widgets. Drag blocks anywhere on the Free Canvas and resize using their handles. Click the preview or structure list to select a block. Rows, columns and grids remain available inside a group.</li>
            <li><b>Available values</b> expands into coloured, searchable groups. Choose a value directly or insert it into combined text. Missing numeric readings show a dash, not zero.</li>
            <li>States use the first matching rule. Match all or any conditions to hide a block, replace text, change an icon or its emphasis. The preview identifies the matching rule; hidden blocks stay outlined while editing.</li>
            <li>Test compact sizes, long names and missing data. Preview samples never change a race. If the content is crowded, enlarge it or use fewer blocks.</li>
            <li>Save, then add from <b>My widgets</b>. Each layout receives an independent copy. Backgrounds, gradients, accents, borders, depth and text settings use the normal Layout Editor controls. The Builder saves content, not preview appearance.</li></ul>`
        },
        {
          id: 'widgetfreecanvas',
          title: 'Widget Builder: arranging your canvas',
          note: 'Drag, resize, group, align and lock',
          body: `<ul><li>Drag an element to move it. Eight handles resize its box; values and labels fit together inside it. Position and size use percentages, so your arrangement scales with the widget.</li>
            <li>Use <b>Snap</b> with a 1%, 2% or 5% grid, or choose guides only. Guides align edges and centres with the canvas and other elements. Hold Alt to bypass snapping.</li>
            <li>Shift-click or Ctrl-click sibling elements to select several. <b>Group selection</b> lets them move and resize together. Alt-click selects a child inside the selected group. <b>Ungroup</b> keeps their positions.</li>
            <li><b>Position &amp; size</b> provides exact left, top, width and height percentages. Alignment buttons use the canvas for one element, or the selection bounds for several.</li>
            <li>Use <b>Bring to front</b>, <b>Send to back</b>, Forward or Backward for overlapping content. Lock protects placement. Unlock a group and its children before ungrouping.</li>
            <li>With the canvas focused, arrows move 1 pixel; Shift-arrows move 10. Escape cancels a drag. Each completed gesture is one Undo step.</li></ul>`
        },
        {
          id: 'widgetcomposeroptions',
          title: 'Widget Builder options',
          note: 'Component controls, rule limits and readable previews',
          body: `<ul><li>Standard widget blocks keep their applicable settings: choose saved picture sets or teams, adjust size sliders, and position or zoom pictures. Their race warnings keep readable colours.</li>
            <li>Each block allows 12 rules, with up to eight conditions per rule. A message explains when the limit is reached; your existing rules remain intact.</li>
            <li>Long names wrap within their block. If a composition is crowded, the Builder explains this below the preview. Enlarge the widget or reduce its contents to keep values readable.</li></ul>`
        },
        {
          id: 'layouteditor',
          title: 'Placing widgets',
          note: 'Snapping, the pink lines and Tidy to grid in the Layout Editor',
          body: `<ul><li>A widget you drag <b>snaps</b> to the grid (5 units), to the edges of other widgets and to your guidelines. The magnet is small: it pulls from 3 units away. A <b>pink line</b> shows where an edge lines up exactly.</li>
            <li>Hold <b>Ctrl</b> (Cmd on a Mac) while you drag or resize to snap to the grid only, without the magnets. Untick <b>Snap to grid, widgets and guidelines</b> to move freely.</li>
            <li><b>Arrange</b> (side panel): type the exact place and size under <b>Position and size</b>. <b>Tidy to grid</b> moves every edge of the selected widgets to the nearest grid line, so widgets that touch keep touching. With nothing selected the button is <b>Tidy all widgets to the grid</b>. Undo puts them back.</li>
            <li>Select several widgets with Shift-click or a rectangle, or all with Ctrl+A. <b>Duplicate</b> makes copies for the next lane.</li>
            <li><b>Try it</b> (above the canvas, or on a layout's card) plays a sample race: the staging, the tree, the splits and the finish. Nothing is saved.</li>
            <li>A custom text with a word it does not know is ringed in amber; the side panel says which word to use. The chip beside <b>Saved</b> lists the race setups that use the layout, and <b>Delete</b> asks what they use instead.</li></ul>`
        },
        {
          id: 'arranging',
          title: 'Arranging several widgets',
          note: 'Align, spread out, one size, mirror and resize in the Layout Editor',
          body: `<ul><li>Select several widgets (Shift-click, a rectangle, or Ctrl+A). In <b>Arrange</b> (side panel): <b>Align</b> to the selection (one widget aligns with the page), <b>Spread out evenly</b> across or down (three or more; the outer two stay) and <b>Width</b> and <b>Height</b> to give them all one size.</li>
            <li>A dashed frame with four corner handles shows round the selection. Drag a corner to <b>resize them all together</b>: every widget scales with the frame. It snaps like a single widget does (Ctrl: the grid only).</li>
            <li><b>Mirror</b>: <b>In the selection</b> swaps left and right inside the frame, <b>Flip top to bottom</b> does the same up and down, <b>Across the page</b> moves each widget to the other side of the middle of the page. Made copies for the next lane with <b>Duplicate</b>? Select them and mirror them across the page for a symmetrical layout.</li>
            <li><b>Layer</b> changes which overlapping widget is on top: bring it to the front or forward one layer, or send it backward or all the way to the back. Its shadows follow the same order on the timing page, second display and fullscreen view.</li>
            <li>Mirroring left to right also swaps left and right text alignment and flips the pictures that have a Mirror setting (car picture, portrait).</li>
            <li>Each action is one step: <b>Undo</b> brings everything back.</li></ul>`
        },
        {
          id: 'custom',
          title: 'Customization',
          note: 'Layouts, widgets, results, audio and pictures',
          body: `<ul><li><b>Layout Editor</b> makes the race screen and a second display out of widgets.</li>
            <li><b>Race Results Screen</b> chooses the look of what is shown after a race.</li>
            <li><b>Audio sets</b> choose what the voice says. <b>Picture sets</b> hold your own pictures for the lights and the portraits; what you leave empty is drawn by the app.</li>
            <li><b>Widget Builder</b> makes widgets of your own.</li></ul>`
        },
        {
          id: 'widgetappearance',
          title: 'Widget appearance',
          note: 'Backgrounds, gradients, borders, accents and depth',
          body: `<ul><li>Select a widget in the Layout Editor. <b>Content</b> chooses what it shows; <b>Look</b> controls its surface. Choose Solid, Gradient or None, then Theme, Lane colour or Custom. Choose the background colour first. The second colour of a gradient fades over that background. Opacity fades the whole surface; the text stays.</li>
            <li>Choose one of eight gradient directions, type an angle from 0 to 359 degrees, or reverse it. Zero points up, 90 right, 180 down and 270 left. Border and accent colours are independent: use a shade of the background, lane colour, custom colour or none. Accents can follow the top, left or right edge.</li>
            <li>The settings are in folders: <b>Arrange</b>, <b>Content</b>, <b>Text</b>, <b>Look</b>, <b>Effects</b>, <b>Race states</b> and <b>Saved styles</b>. Inside are subjects of one line that say how they are set; click one to change it. Seldom-used settings are under <b>More settings</b>. An amber dot marks what you changed; <b>Back to standard</b> undoes it for that subject. <b>Find a setting</b> searches them all, also by their older names.</li></ul>`
        },
        {
          id: 'widgetfonts',
          title: 'Widget fonts',
          note: 'Bundled fonts and High Visibility',
          body: `<ul><li>Select a widget in the Layout Editor and open <b>Title &amp; text → Fonts</b>. Choose separate title, value and supporting-text fonts and weights. <b>Follow layout</b> uses the defaults under the toolbar's <b>Widget appearance → Fonts</b>. Supporting text can follow the value font.</li>
            <li>Inter, Barlow Condensed and Roboto Mono are bundled for offline use. <b>High Visibility fonts</b> chooses Inter Black for titles and values, with bold Inter for supporting details. It changes fonts only; use the existing sizing, spacing and contrast controls for further adjustments.</li>
            <li>Fonts apply to normal widgets and Builder content. Automatic and manual sizing still apply; text refits after fonts load. Enlarge crowded widgets to keep labels readable. Icons and artwork keep their design.</li></ul>`
        },
        {
          id: 'widgetlocalfonts',
          title: 'Installed widget fonts',
          note: 'This computer, second displays and font fallback',
          body: `<ul><li><b>Browse installed fonts</b> lists this computer's font families when supported and permitted. With a selector focused, type a font name to find it. If browsing is unavailable, the bundled fonts remain available.</li>
            <li>Only the font name and requested weight are saved, never the local font file. A second window on this computer shares its fonts. A phone or another computer uses bundled Inter if the chosen font is missing. The saved selection is kept; its availability is shown in settings.</li>
            <li>Bundled fonts offer their available weights. Installed fonts use the closest weight provided by that family. Choose a bundled font for consistent lettering across different devices. Reset font overrides to follow the layout again; copying appearance does not copy fonts.</li></ul>`
        },
        {
          id: 'widgetoptionviews',
          title: 'Widget options and previews',
          note: 'Display styles, readable text and conditional settings',
          body: `<ul><li>Content controls depend on the chosen display style.</li>
            <li>Automatic sizing fits the available space. Manual sizing adds an optional <b>Shrink to fit</b> switch. Text has a readable minimum; pictures yield space to words but retain a usable size. Enlarge a crowded widget or show fewer fields.</li>
            <li>Layout and Builder previews use an isolated sample race and the same display calculations as live timing. They never change your current race. State-dependent choices only appear in the relevant situation: a red-light colour needs a red light. Select a picture before expecting its content to appear.</li></ul>`
        },
        {
          id: 'widgettext',
          title: 'Widget text and sizing',
          note: 'Automatic or manual sizes, pictures and readable text',
          body: `<ul><li><b>Title &amp; text</b> offers Automatic and Manual sizing. Manual can set the primary value, supporting text and labels. Titles have their own size and alignment. Sizes use a layout 1000 units wide and scale with the display.</li>
            <li><b>Automatic</b> fits the available content area. Single values grow with the widget; lists reserve space for an enabled title. <b>Manual</b> keeps your chosen size, with optional <b>Shrink to fit</b>. Titles, values, supporting text and labels can be set as low as 6. The automatic minimum is measured in screen pixels; a smaller manual value is respected. Keep larger sizes for screens viewed from a distance.</li>
            <li>Long names and descriptions can wrap, fit on one line or shorten with an ellipsis. Picture, avatar and gauge size can be adjusted separately. Specialised graphics retain their own content controls. Automatic contrast chooses text for the background; Theme and Custom are optional.</li></ul>`
        },
        {
          id: 'widgetdefaults',
          title: 'Layout defaults and copying',
          note: 'Shared appearance with individual overrides',
          body: `<ul><li>The toolbar's <b>Widget appearance</b> button sets defaults for this layout, including future widgets. Save defaults to apply them; Cancel discards the dialog changes. A widget's own setting wins. <b>Back to standard</b> in a widget's subject (Background, Border, Stripe…) clears only that subject's settings, so it follows the layout again.</li>
            <li><b>Copy the look</b> and <b>Paste the look</b> (Saved styles) transfer the whole look: theme, background, border, stripe, shape, fonts and text, glow, effects, slant, flash and colour rules. Between two widgets of the same kind their own colours and style go along too. Lane, place, size, title text and what is shown stay. Select several widgets to paste on all of them. Undo and Redo restore settings.</li>
            <li>Existing layouts retain their original styling until you change it. New Lane colour controls use the standard lane palette if no colour is saved. A global widget has no lane accent.</li></ul>`
        },
        {
          id: 'widgetstyles',
          title: 'Saved widget styles',
          note: 'Reusable looks with independent copies or linked updates',
          body: `<ul>          <li><b>Saved styles</b> keep the whole look of a widget: theme, colours, border, shape, fonts and text, glow, effects and slant, and for widgets of the same kind their own colours and style. A style saved before version 2.11 keeps what it held; <b>Update linked widgets</b> or saving it again completes it. <b>Use it</b> applies a copy; <b>Use it and follow its changes</b> links, to update several widgets together. <b>Update linked widgets</b> replaces their appearance with the selected widget's appearance. Unlink keeps the current look. Styles belong to the layout and travel with its export; export/import a style separately to reuse it in another layout. Content, lane, position, decimals and rules never change.</li></ul>`
        },
        {
          id: 'widgetformat',
          title: 'Text effects and spacing',
          note: 'Outline, shadow and the space inside a widget',
          body: `<ul>            <li><b>Text outline &amp; shadow</b> adds a thin outline or soft shadow to help lettering stand out. Choose its colour to suit the background. Advanced spacing can set each edge separately.</li></ul>`
        },
        {
          id: 'widgetrules',
          title: 'Custom appearance rules',
          note: 'Conditional colours and their priority',
          body: `<ul>          <li><b>My own rules</b> (under Race states) apply a colour to text, border, both, accent or background when a value matches. The first enabled matching rule wins: put a margin under 0.005 s above a margin under 0.01 s. Missing values do not match. A rule overrides ongoing state styling; Preview colour shows the selected effect without changing race data. Removing a rule restores the saved appearance.</li></ul>`
        },
        {
          id: 'audiobooth',
          title: 'Commentary Booth',
          note: 'The voice, presets, racer names and a sample race',
          body: `<ul><li>An audio set opens on <b>The voice &amp; presets</b>: the voice, its speed and pitch, how racers are called, and <b>Plays on</b> (which speaker plays the sound files, recorded names and ambient sounds; the voice itself plays on the speaker Windows uses). Type a sentence and press <b>Hear it</b>.</li>
            <li><b>How much it says</b>: Essential, Club and Broadcast as cards, with how many calls each has on and which one your set is closest to. Choosing one shows the calls that change before you apply it; your own sentences and recordings stay.</li>
            <li><b>Play a sample race</b> plays your set from the start to the winner in about a minute, and shows what was said.</li>
            <li><b>Racer names</b>: when the voice says a name wrong, write it as it sounds (Byorn for Bjorn), or record it (up to 4 seconds) or choose a sound file. A recording plays wherever the name is said in a race.</li>
            <li>The editor keeps its place when you change something.</li>
            <li>More voices: the app uses the voices Windows offers to programs (SAPI voices). The newer Natural and Neural voices of Windows are not offered to programs by Windows itself.</li></ul>`
        },
        {
          id: 'audio',
          title: 'Audio calls',
          note: 'Choose, preview and tune the commentary',
          body: `<ul><li>Create an <b>audio set</b> in Customization › Audio sets and choose it in the race setup. No audio set keeps the race silent. The sound comes from the computer that runs the race.</li>
            <li>Every call has its own sentences: the pair that is called, a red light, the winner, the figures, a holeshot, a breakout, a record, a rerun, a stopped run. Switch on what you want to hear.</li>
            <li><b>What goes first</b>: a stopped run and the start of the event end what is being said. A racer who calls, the shot clock and a lost connection cut off the figures and the news. Who won, who comes to the strip and who is next always wait their turn. The figures make way first when it gets busy.</li>
            <li>Nothing is said from the moment both cars are staged until the tree is over.</li>
            <li><b>Insert a value</b> puts a name or a figure in a sentence. When a figure is missing that sentence is skipped, so keep a simple one beside it.</li>
            <li>A call can also play a recording, or a recording and then speech.</li></ul>`
        },
        {
          id: 'audioconditions',
          title: 'Audio conditions and playback',
          note: 'Fallbacks, profiles and repeat limits',
          body: `<ul><li><b>Conditions</b> can keep a sentence for one racer. It is then said instead of the sentences for anyone when the call is about that racer. Preview call plays example text; Check conditions checks a labelled example event, not the live race.</li>
            <li><b>Minimum time between calls</b> applies per racer or to the whole call. Voice &amp; Playback sets the voice, volume, rate and how long commentary may wait. Who won, who comes to the strip and what stops the race never get too old to be said. Playback diagnostics explains skipped messages.</li>
            <li>Racers can be called by name, nickname or callsign. Voice &amp; Playback includes <b>Voice report</b>, which lists voices available to the app. It can be copied for troubleshooting.</li></ul>`
        },
        {
          id: 'ambient',
          title: 'Ambient sounds',
          note: 'Engines, the crowd and other sounds of your own',
          body: `<ul><li>The <b>Ambient sounds</b> tab of an audio set plays your own sound files at moments of a race. No sounds come with the app: a sound without a file stays silent.</li>
            <li>They have a volume of their own and go down while the voice speaks. A sound can have several files; one is chosen each time.</li></ul>`
        }
      ]
    ],
    [
      'Hardware and settings',
      [
        {
          id: 'hardware',
          title: 'Timing hardware',
          note: 'What times the passes',
          body: `<ul><li><b>App Settings › Timing Hardware</b>. The big card says what times the passes and if it is connected. One source times at a time; <b>Use it</b> changes it.</li>
            <li><b>SlotForge Stage board</b>: an Arduino Mega, Nano or Uno, or an ESP32, with our sketch. It runs the tree and times every beam in microseconds. This is the full set: reaction time, splits, ET and speed.</li>
            <li><b>TrackMate DragPro</b> 2000, 3000 and 500 (wired): the unit runs its own tree and times the beams. You get the reaction time, the splits, the speed and the ET. The times come in when the run is over. Choose your unit on its page under Timing Hardware. It cannot switch lane power.</li>
            <li><b>TrackMate</b>’s circuit interface and <b>timing plugins</b> give a finish only: an ET from the green, no reaction time.</li>
            <li><b>Virtual strip</b>: simulated cars, to try the app. <b>No hardware</b>: the tree with keys, times typed in, or a judge at the finish.</li>
            <li><b>Live strip</b> shows every beam as it is blocked. Nothing there is saved.</li></ul>`
        },
        {
          id: 'stageboard',
          title: 'The SlotForge Stage board',
          note: 'Sketch, pins, sensors and Find the beams',
          body: `<ul><li>The <b>Sketch</b> tab gives one sketch for every board. Open it in the Arduino IDE, choose your board and upload. Nothing in it has to be changed.</li>
            <li><b>Board &amp; pins</b> shows the pin of every beam, bulb, win light and relay, per lane. The recommended wiring is filled in; type another pin when yours differs. A new board gets its pins with <b>Put these pins on the board</b>. <b>Print the pin map</b> is for beside the soldering iron.</li>
            <li>Check the pins against your wiring before you connect the board. The app cannot see what hangs on an output: a relay on a pin that is set as an amber switches with that amber.</li>
            <li><b>Find the beams</b>: roll a car down each lane and the app learns which pin is which beam. Your wiring can stay as it is.</li>
            <li><b>Sensors &amp; relays</b>: which way your sensors, relays and lamps switch, how short a flicker of the staging beams is ignored, and how long a beam is ignored after a car.</li>
            <li><b>Sensor test</b> counts how often every beam breaks and how long the last break took. One car, one break. A beam that <b>keeps switching</b> is named there, and also during a race.</li>
            <li>A Nano or Uno has room for six beams per lane; its tree, win lights and relays go through three 74HC595 chips.</li></ul>`
        },
        {
          id: 'lampboard',
          title: 'The lamp board',
          note: 'A second board for lamps far away',
          body: `<ul><li>Optional: a second Arduino or ESP32 that only drives lamps. Use it for win lights at the finish, or for a second tree for the spectators, so no long lamp wires run along the strip.</li>
            <li>It has the <b>same sketch</b> as the timing board. Its page is <b>App Settings › Timing Hardware › Lamp board</b>: connect it, choose the lamps, check the pins and put them on the board. A Nano has a pin for every lamp.</li>
            <li>It works next to any timing hardware, and also without.</li>
            <li>Its lamps go through the computer, so they come on a moment later than those of the timing board. Let the racers start on the tree of the timing board.</li>
            <li>It times nothing, and it never switches lane power. A board with beams, buttons or relays on its pins is not used for lamps.</li>
            <li>Two boards of the same type look the same to the computer. SlotForge Stage then asks each board what is on its pins, which takes a few seconds. When it still cannot tell, it connects nothing by itself and you choose the port.</li>
            <li>When it drops out, the race goes on and the race window says so. It comes back by itself when you plug it in again.</li></ul>`
        },
        {
          id: 'buttons',
          title: 'Buttons at the strip',
          note: 'Stop, lane calls, next pair, swap lanes',
          body: `<ul><li>Buttons on the SlotForge Stage board get their pins on its page, tab <b>Buttons</b>. They need sketch 1.2 or later. Every button is optional.</li>
            <li><b>Stop</b> cuts the power of both lanes at once and stops the tree. The board does it by itself. The run is aborted, and nothing starts until you press <b>Continue</b> (G) here or on the Race Director page.</li>
            <li><b>Lane call</b>: a racer presses it before the tree. The start waits and every screen says who called. Press Continue when it is solved. Once the tree runs it does nothing. The same tab has a setting to only show a call, or to ignore it.</li>
            <li><b>Next pair</b> and <b>Swap lanes</b> do the same as C and S.</li>
            <li>Take a stop button with two contacts, and let the second one break the wire to the coils of the power relays. The lanes then lose power even when the board or the computer hangs.</li>
            <li>The call button of TrackMate’s circuit interface also stops the run, but through the computer. That only works while the app runs.</li></ul>`
        },
        {
          id: 'wiring',
          title: 'Wiring sensors and lamps',
          note: 'Resistors, power and light',
          body: `<ul><li>Put a <b>4.7 k resistor</b> from the signal of every sensor to 5 V (on an ESP32: to 3.3 V). Without it the motors can switch a beam by themselves.</li>
            <li>A pair of infrared sensors takes about 25 mA. USB gives 500 mA, and the board needs a part of it. With more than about 16 beams, or with relays on the same 5 V, use a separate regulated <b>5 V supply of 2 A</b>: its plus to the sensors and relay modules, its minus to them and to the GND of the board. Never connect that plus to the 5V pin or VIN of the board.</li>
            <li>An ESP32 pin takes 3.3 V at most: feed or pull up its sensor signals with 3.3 V, never 5 V.</li>
            <li>Lamps go through a driver chip (ULN2803A), never straight on a pin. For 12 V lamps, connect the minus of their supply to the GND of the board.</li>
            <li>Keep sunlight and halogen lamps off the sensors. Mount the pair across the slot or overhead, at the height where the body of every car breaks the beam.</li>
            <li>Keep the sensor wires away from the wires to the track.</li></ul>`
        },
        {
          id: 'lanepower',
          title: 'Lane power',
          note: 'A relay per lane that the board switches',
          body: `<ul><li>The board never carries the track voltage. It gives a small signal to a <b>relay module</b>, and the contact of that relay switches the plus wire of one lane: track supply plus, fuse, relay COM, relay NO, controller, lane. The minus goes straight back to the supply. The drawing is in Timing Hardware, under <b>Sensors &amp; relays</b>, and on the printed pin map.</li>
            <li>The module gets 5 V, GND and one pin of the board. Set its jumper to <b>H</b> and take the <b>NO</b> contact, so the lane is dead when the board is off.</li>
            <li>The minus of the track supply never goes to the board.</li>
            <li>The rule profile says when a lane has power: always, on at the green (a proxy race, the board drives), or off after a foul.</li>
            <li>No relays? Everything is timed as usual. Clear the boxes of the lane power relays in <b>Board &amp; pins</b>; those rules then switch nothing.</li>
            <li>The board switches the power off and both red bulbs on when the app stops or the cable comes out, after three seconds. Keep a real switch in the track supply as well: the board is not an emergency stop.</li>
            <li>Test it in Beam Check. Take the car off the lane, or hold it.</li></ul>`
        },
        {
          id: 'timingplugins',
          title: 'Timing plugins',
          note: 'Other hardware through a separately installed plugin',
          body: `<ul><li>Install a <b>.slotforge-plugin</b> in App Settings › Plugins. Start it only if you trust its author: it is code that runs on your computer.</li>
            <li>In Timing Hardware open <b>Plugin</b>, choose the driver, put its channels on lane 1 (left) and lane 2 (right), save and connect.</li>
            <li>It gives the finish: the ET runs from the green and there is no reaction time.</li></ul>`
        },
        {
          id: 'calculations',
          title: 'Calculations',
          note: 'Scale speed, beam places, dial-in and margin',
          body: `<ul><li><b>App Settings › Calculations</b> has the drag calculators. Type and read; nothing there changes a race.</li>
            <li><b>Scale speed and ET</b>: the real and the scale speed of a pass. Scale speed is the real speed times the scale; a car of 25 mph in 1/24 does 600 scale mph.</li>
            <li><b>Beam spacing</b>: where every beam goes for a scale and a distance. <b>Dial-in and handicap</b>: an average of your ETs, and how much earlier the slower car leaves.</li>
            <li><b>Package and margin of victory</b>: who wins with two reaction times and two ETs, by how much time, and how many car lengths that is.</li></ul>`
        },
        {
          id: 'settingsnavigation',
          title: 'Finding your App Settings',
          note: 'The Overview, and pages grouped by task',
          body: `<ul><li>App Settings opens on the <b>Overview</b>: a tile per page that says how it stands. An amber dot asks for a look.</li>
            <li><b>Display and units</b>: mph or km/h, metres or feet, three or four decimals for an ET, and lanes called L and R or 1 and 2. The board keeps microseconds; decimals only change what you see.</li>
            <li>Settings save as you change them. The search box above the list, and Ctrl K, find a setting by its name.</li>
            <li><b>Updates and help</b> can start the setup guide again.</li></ul>`
        },
        {
          id: 'look',
          title: 'Look and feel',
          note: 'Themes, name, header picture and logo',
          body: `<ul><li><b>App Theme</b>: a ready-made colour theme, or your own colours. The lanes stay blue (left) and green (right).</li>
            <li><b>Home and club</b>: the name of the app, the welcome, a header picture and your club logo. <b>Display and units</b>: how big the app is drawn and how much the cards stand up from the page.</li></ul>`
        },
        {
          id: 'network',
          title: 'Phones and tablets',
          note: 'Watch and control over the wifi',
          body: `<ul><li><b>App Settings › Network</b>: tick <b>Share on my network</b>. An address and a QR code appear; scan the code with a phone or tablet on the same wifi.</li>
            <li>The browser shows the Live Race pages. The Race Director page asks for the password; without a password it stays closed to other devices.</li>
            <li>The first time Windows may ask if the app may use the network: allow it on private networks.</li></ul>`
        },
        {
          id: 'transfer',
          title: 'Import, export and backup',
          note: 'Share items and keep a safe copy',
          body: `<ul><li>App Settings, <b>Backups and storage</b>, <b>Backups</b>: the last backup and the next one, and <b>Your backups</b>: every backup (automatic, by hand, for safety) with what it holds and <b>Restore…</b>. A restore shows what is lost and first saves what you have now as a backup <b>Before a restore</b>.</li>
            <li><b>Back up now</b> takes a note (Before club night); backups by hand are never removed. Keep the folder on another drive or a USB stick.</li>
            <li><b>Export</b>: find and tick items; <b>Your file</b> lists them with what they use.</li>
            <li><b>Import</b> marks every item <b>New</b> or <b>Already here</b>: <b>Add a copy</b>, <b>Replace mine</b> or <b>Skip</b>. A backup is made first.</li>
            <li>Content Pack and plugin libraries are not in a backup: export packs separately.</li></ul>`
        },
        {
          id: 'sqlitestorage',
          title: 'SQLite storage and conversion',
          note: 'Choose when to convert an existing database',
          body: `<ul><li>New installations use SQLite automatically. Existing JSON users can choose <b>Convert and continue</b>, <b>Remind me in a week</b>, or <b>Keep using JSON</b>. Closing the prompt postpones it for a week. Keeping JSON stops reminders.</li>
            <li>You can still convert under <b>App Settings → Backups and storage → Database storage → Convert to SQLite and restart</b>. Finish races and other work first.</li>
            <li>SlotForge Stage verifies a separate copy before switching. Your original JSON database, settings and recovery files are retained. Space is estimated before conversion/restore; keep room for originals and recovery copies. Large collections take longer.</li>
            <li>SQLite shares identical media bodies and uses bounded list previews; full views and exports keep originals. Database storage shows shared media savings and reusable pages; deleting pictures may not shrink the file.</li>
            <li>After conversion, new changes go only to SQLite. Old JSON files no longer represent your current database. See <b>SQLite backups and recovery</b> before restoring or downgrading.</li></ul>`
        },
        {
          id: 'sqlitebackups',
          title: 'SQLite backups and recovery',
          note: 'Keep recovery copies and restore safely',
          body: `<ul><li>Under <b>App Settings → Backups and storage → Backups</b>, <b>For large collections</b>, choose a <b>native backup folder</b>. Keep the entire folder together. JSON compatibility backups remain available for smaller collections, with a runtime limit of about 512 MiB.</li>
            <li>Restoring restarts SlotForge Stage, retains the previous SQLite generation and a safety snapshot, and selects a verified copy. Allow disk space for all copies.</li>
            <li>Failed conversion or restore offers to close and retry, or cancel and reopen the previous database. Interrupted first installation retries next launch; it has no previous database. A damaged selected database never silently falls back to older JSON.</li>
            <li>Before downgrading, export a current JSON compatibility backup within its size limit and restore it in a compatible build. Native backup folders require SQLite-capable SlotForge Stage. Keep the whole profile when investigating recovery; do not delete storage markers or copy an open database file alone.</li></ul>`
        },
        {
          id: 'sqliteperformance',
          title: 'SQLite performance and saving',
          note: 'Background writes, indexed histories and recovery checkpoints',
          body: `<ul><li>SQLite saves individual records through a background worker. The old background-save checkbox applies only to JSON.</li>
            <li>Home reads indexed summaries rather than loading all passes. The first open after an index upgrade can take longer on very large histories; later opens reuse it. Indexes require extra disk space.</li>
            <li>Corrections, deletions and restored backups keep summaries in sync. Finalized results and their pass counters are committed together.</li>
            <li>An abrupt exit can lose activity since the last saved checkpoint. Use normal shutdown when possible and keep regular backups.</li></ul>`
        },
        {
          id: 'contentpacks',
          title: 'Content Packs and plugins',
          note: 'Share collections; manage trusted extensions',
          body: `<ul><li>Open <b>App Settings → Content Packs</b>. Choose a <b>.slotforge-pack</b>, review its author and contents, then install. Packs contain existing layouts, widget compositions, image and audio sets and colour palettes. Scripts, CSS, HTML and remote assets are rejected.</li>
            <li><b>Add to my content</b> imports editable copies with their dependencies. Find them in the usual editors. <b>Apply theme</b> changes your Custom palette only when you choose it.</li>
            <li>Disable or remove a pack to stop using its library. Existing copies, edits and applied themes remain. An update refreshes the library only; one previous version is available for rollback.</li>
            <li><b>Create and share</b> exports selected content and dependencies. Personal database links must be removed first. Export installed packs separately when backing them up; database backups contain your copied content, not the library. Pack changes are locked during a race and results review.</li>
            <li><b>Plugins</b> runs separately installed trusted JavaScript with settings, commands, logs and storage. Install a <b>.slotforge-plugin</b>, then explicitly start it. Code has your operating-system access; only start trusted plugins. Stop disables future automatic startup. Updates and rollback stay disabled. Timing drivers are available under Timing Hardware. See <b>Plugin widgets, pages and tools</b> for display features.</li></ul>`
        },
        {
          id: 'plugindisplays',
          title: 'Plugin widgets, pages and tools',
          note: 'Extend displays with separately installed code',
          body: `<ul><li>Install and start a trusted <b>.slotforge-plugin</b> under <b>App Settings → Plugins</b>. Plugins are separate from the app and from data-only Content Packs.</li>
            <li>In the Layout Editor, open <b>Plugins</b> and add a <b>Plugin lane widget</b> or <b>Plugin race widget</b>. Choose the contribution under Content. Its own inputs appear below; ordinary fonts, backgrounds, borders, accents and scaling still apply.</li>
            <li>Previews use sample data. Main and second race screens use live data, refreshed at most twice a second. Network viewers receive display data only. A missing, disabled or failed plugin shows an explanation; saved layouts and inputs remain.</li>
            <li><b>Customization → Plugin Pages &amp; Tools</b> lists contributed pages and tools. Apply inputs to refresh a page. Run tool is explicit and unavailable during a race or results review. With no race open, pages label their sample data.</li>
            <li>Layout exports include the plugin reference and inputs, not executable code. Share and install the original plugin package separately. Display APIs do not change times, results or race rules.</li></ul>`
        },
        {
          id: 'performance',
          title: 'Performance',
          note: 'Is the app slow? Measure it',
          body: `<ul><li>Open <b>App Settings, Performance</b>. The report there updates every second while the folder is open: the frames a second the window draws, the slowest frame, how long a screen update takes, the CPU the app uses (window, graphics and the core of the app), how long the core was stuck, how long the race save takes, and whether the window is drawn by the graphics card or by the processor. On a Raspberry Pi it also shows the model, the temperature and the processor speed.</li>
            <li><b>Copy report</b> puts it on the clipboard, to paste in a message. It also names the widgets and the parts of a screen update that take the most time, the worst figures since the race started, a row every 30 seconds (does the app get slower during a race?), when the core was stuck and which windows are open (the Live Race tab is a second window). Switch the line on before the race starts; copy the report during the race or after it.</li>
            <li>Tick <b>Show the Performance line on the race screen</b> for a small line with the same figures under the buttons of the race screen. It is off to begin with, and costs a little itself.</li>
            <li>Nothing is measured while the folder is closed and the line is off. On a slow computer, <b>Depth</b> Flat (Look and feel) is lighter to draw, and so is the tickbox <b>Draw the changing text of each widget on its own layer</b> (on to begin with; the report says which look you have).</li></ul>`
        }
      ]
    ]
  ];

  const folders = () => SECTIONS.reduce<SF.HelpFolder[]>((all, [, list]) => all.concat(list), []);
  let guide;
  // (2.4.0, "Help Desk") what you read lately and the settings that match a search come from the app (HelpDesk, SettingsIndex) when it runs
  const desk = () => (typeof HelpDesk !== 'undefined' ? HelpDesk : null);
  const view = () =>
    (guide ||= (typeof module !== 'undefined' ? require!('./helpview.js') : HelpView).create({
      folders,
      WELCOME,
      tones: SYSTEM_TONE,
      recent: () => (desk() ? desk()!.recent() : []),
      read: (id: string) => desk() && desk()!.read(id),
      settings: (q: string) => (desk() ? desk()!.settings(q) : [])
    }));
  const html = () => view().html();
  const render = (box: HTMLElement, options: unknown) => view().render(box, options);
  return { html, render, folders, SECTIONS, WELCOME, view, tones: SYSTEM_TONE };
})();
if (typeof module !== 'undefined') module.exports = Help;
