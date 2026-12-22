// Help article content. HelpView supplies navigation, search and learning examples.
// Stable article ids keep all existing subjects addressable.
const Help = (() => {
  // Help follows the same visual language as Race Setup and the Audio editor.
  // Mixed-topic folders intentionally stay neutral rather than pretending to be one system.
  const SYSTEM_TONE = {
    penaltytiers: 'penalty'
  };

  const WELCOME = `<section class="help-welcome">
    <h3 tabindex="-1">Your first race, step by step</h3>
    <p class="help-lead">Start with a basic race. Add penalties and classes when you’re ready.</p>
    <div class="help-plain"><b>In plain words</b><p>Create your track, add the people and cars, then choose a race setup. You can try it with simulated cars before connecting hardware.</p></div>
    <ol class="help-steps">
      <li><div><b>Add your track</b><small>Database → Tracks. A name and the number of lanes are all you need to begin. Track length is useful for distance and speed.</small></div></li>
      <li><div><b>Add a driver and a slotcar</b><small>Database → Drivers / Slotcars. The extra details can wait.</small></div></li>
      <li><div><b>Create a race setup</b><small>Race Setup → Race Setups. Choose the Kind of session, your track and when the race ends, then Save.</small></div></li>
      <li><div><b>Pick who drives and start</b><small>Home → Start a Race. Select the setup, drivers and cars, then Start race.</small></div></li>
    </ol>
    <details class="help-more"><summary>Can I try it without timing hardware?</summary><p>Yes. Choose None under App Settings → Timing Hardware. Use Simulated cars on the race screen, or the number keys 1–8 to count laps. When connecting a real track, select and configure the interface you actually use.</p></details>
  </section>`;

  // [group heading, [folders]]; a folder is { id, title, note, body }
  const SECTIONS: [string, SF.HelpFolder[]][] = [
    [
      'Setting things up',
      [
        {
          id: 'sqlitestorage',
          title: 'SQLite storage and conversion',
          note: 'Choose when to convert an existing database',
          body: `<ul><li>New installations use SQLite automatically. Existing JSON users can choose <b>Convert and continue</b>, <b>Remind me in a week</b>, or <b>Keep using JSON</b>. Closing the prompt postpones it for a week. Keeping JSON stops reminders.</li><li>You can still convert under <b>App Settings → Backups and storage → Database storage → Convert to SQLite and restart</b>. Finish races and Paddock operations first.</li><li>Timing verifies a separate copy before switching. Your original JSON database, settings and recovery files are retained. Space is estimated before conversion/restore; keep room for originals and recovery copies. Large collections take longer.</li><li>SQLite shares identical media bodies and uses bounded list previews; full views and exports keep originals. Database storage shows shared media savings and reusable pages; deleting pictures may not shrink the file.</li><li>After conversion, new changes go only to SQLite. Old JSON files no longer represent your current database. See <b>SQLite backups and recovery</b> before restoring or downgrading.</li></ul>`
        },
        {
          id: 'sqlitebackups',
          title: 'SQLite backups and recovery',
          note: 'Keep recovery copies and restore safely',
          body: `<ul><li>Under <b>App Settings → Backups and storage → Backups</b>, <b>For large collections</b>, choose a <b>native backup folder</b>. Keep the entire folder together. JSON compatibility backups remain available for smaller collections, with a runtime limit of about 512 MiB.</li><li>Restoring restarts Timing, retains the previous SQLite generation and a safety snapshot, and selects a verified copy. Allow disk space for all copies.</li><li>Failed conversion or restore offers to close and retry, or cancel and reopen the previous database. Interrupted first installation retries next launch; it has no previous database. A damaged selected database never silently falls back to older JSON.</li><li>Before downgrading, export a current JSON compatibility backup within its size limit and restore it in a compatible build. Native backup folders require SQLite-capable Timing. Keep the whole profile when investigating recovery; do not delete storage markers or copy an open database file alone.</li></ul>`
        },
        {
          id: 'sqliteperformance',
          title: 'SQLite performance and saving',
          note: 'Background writes, indexed histories and recovery checkpoints',
          body: `<ul><li>SQLite saves individual records through a background worker. The old background-save checkbox applies only to JSON.</li><li>Home reads indexed summaries rather than loading all laps. The first open after an index upgrade can take longer on very large histories; later opens reuse it. Indexes require extra disk space.</li><li>Corrections, deletions and restored backups keep summaries in sync. Finalized results and their lap counters are committed together.</li><li>An abrupt exit can lose activity since the last saved checkpoint. Use normal shutdown when possible and keep regular backups.</li></ul>`
        },
        {
          id: 'multiclass',
          title: 'Multi-Class Systems',
          note: 'Entry classes and separate competitions',
          body: `<ul>
          <li>The class of every entry is picked <b>in its lane on Home</b> and kept with the race setup; the system's driver list is the default.</li><li>Create a system in <b>Race Setup › Multi-Class Systems</b>. Add named, coloured classes. Select the system under <b>Race Setup › Race systems</b>.</li><li>In <b>Database → Slotcars → Basics → Race Class</b>, choose or create a label such as GT3 or Prototype, then save the car. Multi-Class setups list all Race Class labels; only classes with labelled slotcars can enter a new driver-assigned system. Select the competing classes and assign each participating driver to one class. Home offers only assigned drivers and matching slotcars; changing the driver clears an incompatible car. Every driver sharing a team car must be assigned to the same class. Missing assignments or mismatched cars block starting. Existing systems keep their legacy rules until you choose <b>Use driver assignments and matching cars</b> and save.</li><li>Assignments lock at event start, survive lane rotations, and are saved with results. Later database changes do not rewrite history.</li><li>Mixed heats share the track. Separate heats split the existing plan by class, retaining lane assignments; this can add heats and empty lanes. Separate class heats cannot use overall A/B finals.</li><li>One shared race clock and finish rule remain in force. Virtual rivals are comparisons, without official class positions or points.</li></ul>`
        },
        {
          id: 'classlabels',
          title: 'Managing Race Class labels',
          note: 'Delete unused labels and clear current assignments',
          body: `<ul><li>Use <b>Delete class</b> in the Classes folder, or expand <b>Race Class labels</b> on the systems list, to remove obsolete labels. Confirmation shows affected cars, defaults and systems. Deletion clears current links immediately; leaving the editor does not undo it. Recorded results and events already started retain their saved classes.</li><li>Labels with no slotcars remain visible here so you can remove them. Unchecking a class only leaves it out of this system; Delete class removes the shared database label.</li><li>Exporting historical race results includes their saved class definitions. Importing those results adds the required labels to the destination database.</li></ul>`
        },
        {
          id: 'classpoints',
          title: 'Class points and displays',
          note: 'Overall and class scores are never combined',
          body: `<ul><li>Choose overall points, class points, or both. Class positions determine class points. An empty class table uses the heat or championship table. Each class can override it.</li><li>Heat bonuses, best/dropped heats and ties are recalculated inside each class. Championship guests, fastest-lap and pole bonuses, sprint shares, dropped rounds and team rules use their existing rules within the class.</li><li>Award or undo a saved championship session once for every classification. Use the classification selector to preview its class awards and view class season standings.</li><li>The Leaderboard Editor can show overall, one class or grouped classes. Add Class, Class position, Class gap, Class points and Class best lap cells. Results retain the overall Victory Spotlight and show class winners.</li><li>Enable class announcements in both the system and the Audio Set. Class colours are badges; lane colours retain their usual meaning.</li></ul>`
        },
        {
          id: 'home',
          title: 'The Home tab',
          note: 'Pick a race and start it',
          body: `
        <ul>
          <li>Pick a <b>race setup</b>, then choose a <b>driver</b> and a <b>car</b> for every lane. A lane has the colour of its layout.</li>
          <li>The start lights under the lanes light up as lanes get ready. A row says what it needs; the rest is above the button, so you know why <b>Start race</b> is greyed out.</li>
          <li>If a <b>qualifying</b> was driven on the same track, its winner picks their lane first.</li>
          <li>The band at the top: the date, the track, and lights for the <b>Trackmate</b> or <b>SlotForge Nano</b>, the network and the <b>audio set</b>.</li>
          <li>The cards: the <b>record to beat</b> on this track, the <b>last race</b>, <b>At a glance</b>, <b>Recent races</b> (click one to open its results), <b>Fastest laps this week</b>, <b>Records on all tracks</b>, <b>Top drivers</b>, <b>Personal bests</b>, <b>Rules of this race</b> and <b>Shortcuts</b>, <b>Car Mileage</b> (laps and distance per slot car) and <b>Service Due</b> (click a car to open it), <b>Lane balance</b>, <b>Grid form</b>, <b>Head to head</b>, <b>Championship</b>, <b>Heat standings</b>, <b>Milestones</b>. Most come from saved races. <b>Weather</b>, <b>Tyres Available</b> and <b>Notes</b> are for show: you type them in <b>Customize</b>, as <b>Countdown</b>.</li>
          <li><b>Customize</b>, in the band, sets up the cards like the Leaderboard page: pick the grid with the little squares and a card for every cell. <b>Back to the usual Home</b> undoes it.</li>
          <li>When a race was stopped by a crash or a power cut, a note at the top offers <b>Resume the race</b> (it comes back paused, press Space to go on; a heat race keeps its finished heats), <b>Save what was recorded</b> or <b>Delete it</b>.</li>
        </ul>`
        },
        {
          id: 'database',
          title: 'Database',
          note: 'Tracks, drivers and slot cars',
          body: `
        <ul>
          <li><b>Tracks</b>: a name and the number of lanes are needed. The rest is optional: scale, surface, a picture and the <b>track length</b>. Type the length in (in feet if you chose feet), or let the calculator work it out from the pieces of your track. With a length, the Slotcar Speed widget can show speeds. A <b>lane length modifier</b>, or the length of every lane, gives each lane its own length. A <b>minimum and maximum lap time</b> lets the app ignore crossings that cannot be a real lap.</li>
          <li><b>Drivers</b>: a name, and if you like a nickname, a three-letter callsign, a date of birth, a country flag and an avatar.</li>
          <li><b>Teams</b>: drivers who race together (see Teams, below).</li>
          <li><b>Slotcars</b>: a brand, manufacturer or model, scale, motor, tyres, gearing, weight and pictures. <b>Statistics</b>: a service interval (with a Reset button, and a <b>Service due</b> mark), mileage, wins, deslots and the best lap per track.</li>
          <li><b>Extra fields…</b> on every list adds fields of your own (text, number, date or pick-list). The forms are in folders you can keep closed.</li>
          <li><b>View settings</b> (on every page) opens a small bar where you turn the columns of the list, or the rows of the cards, on and off. It is kept for each page and view.</li>
          <li>Click a <b>row or a card</b> of Slotcars, Tracks or Drivers to see all of it in a window, like a trading card: the main picture, the details, the statistics and (slotcars) the other pictures, which you can click to see large. <b>Edit</b> opens the form.</li>
        </ul>`
        },
        {
          id: 'garage',
          title: 'Database lists',
          note: 'Cards, filters, retire, merge and a club list',
          body: `
        <ul>
          <li><b>The cards</b>: a car without a photo is drawn in its livery with its number, a driver has a helmet and their callsign, a track is drawn with its lanes. Under it are figures from your races: laps, best lap, last raced; races and wins; the record and who holds it.</li>
          <li><b>The bar on top</b>: Add, the search, filters with counts (Service due, Retired, the lanes), <b>Sort</b>, Cards or List, and <b>⋯</b> for Extra fields, View settings and Refresh.</li>
          <li><b>⋯ on a card</b>: a car can be <b>duplicated</b> (no number, no laps) or <b>marked serviced</b>; a driver can be <b>retired</b> (their results stay; Home no longer offers them) or <b>merged</b> into another driver who is in the list twice.</li>
          <li>In the <b>List</b>, tick rows to set the class of cars, mark them serviced, delete them, or retire drivers.</li>
          <li><b>Import a club list</b> (Drivers) reads a CSV file: Name, Nickname, Callsign, Country. Names already there are skipped.</li>
          <li>The <b>car editor</b>: The car (livery colours, Can it race?), Motor and gearing (ratio, one motor turn and top speed worked out), In the race, Service (a meter and a log).</li>
          <li>The <b>track editor</b>: lanes as tiles, <b>Every lane</b> with its length and difference (a box per lane when Measured), a box per sector name. Driver and team editors show <b>On the record</b>.</li>
          <li><b>Delete</b> a driver with results offers <b>Retire</b> or <b>Merge</b> first; type the name to delete anyway.</li>
        </ul>`
        },
        {
          id: 'settingsnavigation',
          title: 'Finding your App Settings',
          note: 'The Overview, and pages grouped by task',
          body: `<ul>
          <li>App Settings opens on the <b>Overview</b>: a tile for every page, grouped by task (<b>Look and feel</b>, <b>Race night</b>, <b>Your data</b>, <b>This computer</b>), saying how it stands; an amber dot asks for a look. The Race Director password is under <b>Race Director, Phones and tablets</b>; Database storage under <b>Backups and storage</b>.</li>
          <li>A page has a side list of its sections; pick one to open it. The settings search, Find and Help links go to where a setting is now.</li>
          <li>Settings save as you change them. Import, export and backup actions still need their own buttons. Import adds copies; restoring a complete backup replaces the database and asks for confirmation.</li>
        </ul>`
        },
        {
          id: 'racingrules',
          title: 'Racing Rules',
          note: 'Your club’s rules, written once, shown everywhere',
          body: `<ul>
          <li><b>Racing Rules</b> is a tab of its own: one text for the whole club, such as your code of conduct or how a deslot is put back.</li>
          <li>Write with a little formatting: headings, bold, colours, highlights, lists and alignment. It is saved as you type.</li>
          <li>The rules show on the <b>Racing rules</b> tile of the Live Race tab, and on phones and tablets.</li>
          <li><b>Export to PDF</b> makes a page to print or hang by the track.</li>
        </ul>`
        },
        {
          id: 'find',
          title: 'Find (Ctrl K)',
          note: 'Every driver, car, track, race, setting and Help topic',
          body: `<ul>
          <li>Press <b>Ctrl K</b> on any page, or <b>Find</b> in the menu. Type a few letters: <b>clb</b> finds Club Oval, and one wrong letter still finds it.</li>
          <li>The best match comes first, with what belongs to it: the races on a track, the team and races of a driver. The chips show one kind (Drivers, Races, Help…).</li>
          <li>On the right: a preview with figures and the actions. <b>Enter</b> does the first, <b>Tab</b> picks another (<b>Its races</b>, <b>Race with it: Home</b>, <b>The standings</b>).</li>
          <li>With nothing typed: <b>Recent</b> and <b>Do</b> (Start the race, Back up now, Add a driver…). Type <b>&gt;</b> to see only the things to do.</li>
          <li>Help for the page you are on: the <b>?</b> beside its title, or <b>F1</b>, opens its article beside the page.</li>
        </ul>`
        },
        {
          id: 'copyandorder',
          title: 'Copying setups and finding records',
          note: 'Independent copies and alphabetical lists',
          body: `<ul>
          <li>Tracks, Drivers and Slotcars appear alphabetically in both List and Grid views. Sorting ignores capital letters and treats numbers naturally: Car 2 comes before Car 10. Slotcars use their displayed brand, manufacturer and model.</li>
          <li>Use <b>Copy</b> beside Edit to make a separate Race Setup or saved system with the same settings. Copies are named “(copy)”, then “(copy 2)” and so on; edit the copy to rename it. Chosen tracks and linked systems stay selected. The original is unchanged.</li>
          <li>Some specialised editors call this action <b>Duplicate</b>.</li>
        </ul>`
        },
        {
          id: 'recordbook',
          title: 'Record Book',
          note: 'Track records, the race log, a driver, a correction',
          body: `<ul>
          <li><b>Racing Records</b> opens with the <b>track records</b> as cards: the record, who holds it, the car, when it was set. <b>Beaten 4×</b> opens the history of the record: each time it was beaten, by how much and how long it stood. <b>⋯</b> on a card can take the lap out of the records (the lap stays in its race; the next fastest takes over).</li>
          <li>The <b>bar</b> finds races by name or driver and filters by track, driver, kind (Races, Heats, Practice, Qualifying, Championship) and period. <b>⋯</b> saves the list as a CSV file.</li>
          <li>The races are listed by <b>month</b>, newest first, with the winner, second and third, and the best lap. Click one to open its full report; <b>Record book</b> takes you back.</li>
          <li>On the right: a driver's <b>personal bests</b> (and how far from the record), their <b>form</b> in the last races, and <b>Full history</b>: races, wins, podiums, a line of their places and every race.</li>
          <li><b>Correct the result…</b> in an opened race adds time, takes laps away or puts a car out after the race was saved, with a reason. The order is worked out again and a championship follows it; the report says it was corrected. Heat races and races scored by points cannot be corrected this way.</li>
        </ul>`
        },
        {
          id: 'statistics',
          title: 'Statistics',
          note: 'Drivers, cars and tracks in figures',
          body: `<ul>
          <li><b>Database › Statistics</b> shows <b>Drivers</b>, <b>Cars</b> and <b>Tracks</b>. On top, <b>the club</b>: races, laps, distance, who won most, the car raced most and the busiest track. Search a name and choose the order; a card opens its page.</li>
          <li>A <b>driver</b>'s page is the one of the Record Book: figures, form, highlights, cars, tracks, head to head and every race.</li>
          <li>A <b>car</b>'s page: races, wins, podiums, the average place, laps and distance, its best lap, the distance since its last service, its form, the drivers who raced it and its best lap on every track against the record.</li>
          <li>A <b>track</b>'s page: the record and how it fell, the average lap, the fastest drivers, the cars and the <b>lanes</b>: each lane's average lap against the others, with a verdict when one lane is clearly slower (worth a look at the braid or the guide slot). Lanes need 5 clean laps to be compared.</li>
          <li>Pit laps, red-flag laps and laps marked too slow count as laps driven but not in the averages and records.</li>
          <li><b>Statistics</b> on the card of a slotcar, driver or track, and a driver's name in the Record Book, open these pages.</li>
        </ul>`
        },
        {
          id: 'results',
          title: 'Results and Records',
          note: 'What has been driven',
          body: `
        <ul>
          <li>Find <b>Racing Records</b> in the last Database sub-tab.</li>
          <li><b>Track records</b>, <b>Personal bests</b> and <b>Sessions</b> keep the results. Open a session for standings, laps, median and average lap, consistency, speed, distance, pits and penalties.</li>
          <li>Use <b>Previous</b> and <b>Next</b> to browse each section. Sessions load when opened, with 100 lap times per page. Statistics always include the complete session, and PDF export includes every lap when selected. If records change while browsing, the pages refresh to keep the results consistent.</li>
          <li>An invalid, removed or out-of-range lap stays visible with a strike-through. It never counts for results records, a Personal Best or a Track Record. This includes the lap interrupted by a red flag.</li>
          <li><b>View settings</b> chooses table columns. <b>Export to PDF</b> chooses the results, heats, laps and columns to print.</li>
          <li>A trophy marks a race winner (not in practice or qualifying); an adjusted result says so beside the driver. <i>Total time</i> is also available as a Leaderboard sort.</li>
          <li><b>The screen after a race:</b> the buttons at the bottom right show the result, the title fight, the photo finish or the race story, each as large as the screen. The second screen shows them in turn. More actions are under <b>More</b>.</li>
        </ul>`
        },
        {
          id: 'calculations',
          title: 'Calculations',
          note: 'The drag calculators (coming)',
          body: `
        <ul>
          <li><b>App Settings → Calculations</b> is the place of the drag calculators: scale speed and ET, beam spacing for your scale and strip, a dial-in suggestion, and package and margin of victory.</li>
          <li>They come in a later version. Nothing on the page changes a race.</li>
        </ul>`
        },
        {
          id: 'setups',
          title: 'Race Setup',
          note: 'Race setups, rule profiles and classes',
          body: `
        <ul>
          <li><b>Race Setups</b> bring together a session's kind, strip, rule profile, classes, screens and audio. The rules of the runs live in a <b>rule profile</b>, so many setups can share one set of rules.</li>
          <li><b>The session</b> chooses the kind: <b>Test &amp; Tune</b> (practice passes), <b>Qualifying</b> (sessions of passes), <b>Eliminations</b> (qualifying, then a heads-up ladder), <b>Bracket</b> (dial-ins, breakouts), <b>Index</b> (every car runs to its class index), <b>King of the Hill</b> (the winner stays on), <b>Match race</b> (best of N), <b>Proxy</b> (mailed-in cars, often a relay launch) or a <b>Club event</b> program (Test &amp; Tune, qualifying and eliminations in one); and the strip.</li>
          <li><b>Event</b> holds the qualifying sessions, the field, best of, the passes of a proxy car, the dial-in rule and whether the track conditions are asked at the start of every session.</li>
          <li><b>Rules and classes</b> chooses the rule profile (none: the standard rules) and the classes that race. <b>Screen and sound</b> chooses the race screens and the Audio Set.</li>
          <li>The side list: <b>Rule Profiles</b>, then the systems of SlotForge Timing that stay until the lap race goes (Penalty Systems, Rotation Setups, Championships, Multi-Class).</li>
        </ul>`
        },
        {
          id: 'setupwords',
          title: 'Race Setups in words',
          note: 'Cards, kinds and the sentence in the form',
          body: `
        <ul>
          <li>Every setup has <b>This race in one line</b>, a sentence with chips that changes with the settings. A section in the rail says <b>Set</b> when it is filled in or changed, and <b>Missing</b> when something essential is missing.</li>
          <li><b>Table</b> and <b>Comparison rows</b> change the overview. Cards show how the session ends, who wins and the penalty system. <b>Start from a kind</b> opens Practice, Qualifying, Race, Heats or Solo already chosen.</li>
          <li>The left rail opens each section: The race, Rounds (a Qualy Shootout), Heats, Start and flags, Race systems (with the pit hold that serves a penalty), Screen and sound and Timing hardware. The note beside each row is a quick summary; click it to jump there.</li>
          <li>Buttons and cards choose a small set of options; switches turn one rule on or off. <b>Used by</b>, below the rail, lists championships that use the setup. Older setups stay compatible.</li>
        </ul>`
        },
        {
          id: 'types',
          title: 'Kinds of session',
          note: 'Kind and Format',
          body: `
        <ul>
          <li>A race setup asks for the <b>Kind of session</b> as cards: Free practice, Qualifying, Qualy Shootout, Race (<b>One race</b>), Heats or Solo. They replace the old Session type list; older setups open as they were.</li>
          <li><b>Free practice</b>: no finish. It runs until you stop it and ranks the drivers by their best lap.</li>
          <li><b>Qualifying</b>: a timed session ranked by best lap. Two drivers with the same best lap: the one who set it first ranks higher. Its winner picks their lane first in the next race on the same track.</li>
          <li><b>Race</b>: over after laps, a distance or a time (<i>The race is over after</i>). Laps or distance: the first to reach them wins; the race ends when the lead car finishes, or when every car has (see Distance races). A time: when it is up every car finishes on its next crossing of the line (that lap counts), and the most laps wins, then the lowest total time (or <i>Cars are compared by</i> Distance, see Time races by distance).</li>
          <li>The <b>Format Heats</b>: several heats, each over after laps, time or distance; the overall result adds the heats up (see Heat races, below).</li>
        </ul>`
        },
        {
          id: 'distance',
          title: 'Distance races',
          note: 'Race for a distance, not for laps or time',
          body: `
        <ul>
          <li>A race and the heats of a heat-based race can be limited by a <b>distance</b>: choose it under <i>The race is over after</i> (or <i>Each heat is over after</i>). The laps follow from the length of each lane (Database, Tracks: the track length and the lane lengths). Home says when a track has none.</li>
          <li><b>The lanes drive</b> the same distance (a shorter lane drives more laps), the same number of laps, or a distance you set for each lane. A car is only seen at the line, so it drives whole laps: on to the line after the distance, or to the nearest lap.</li>
          <li>The first car to drive its distance wins. The others rank by the distance they drove, and a gap is the time between two cars at the same distance. <i>The race may take at most</i> is a safety net.</li>
          <li>The Layout Editor folder <b>Position and Progress</b> has Distance Driven, Distance To Go and Laps To Go. <i>Smoothly</i> counts between two crossings from the lap time; <i>exact</i> changes at the line. They work in any race with laps. The text widgets know {distance}, {distleft}, {lapstogo} and {racedistance}.</li>
        </ul>`
        },
        {
          id: 'comparedist',
          title: 'Time races by distance',
          note: 'Rank a race or heat of a set time by the distance driven',
          body: `
        <ul>
          <li>A race or a heat limited by a <b>time</b> has the setting <b>Cars are compared by</b>: <i>Laps</i> (the standard) or <i>Distance</i>.</li>
          <li>By distance the car that drove the furthest wins: the laps times the length of its lane (Database, Tracks). A shorter lane takes more laps for the same distance, so this is fairer when the lanes differ. With the same distance, or with laps the same laps, the shortest time wins.</li>
          <li>The time ends the race as before: when it is up, every car finishes on its next crossing of the line, and that lap counts.</li>
          <li>Every lane needs a length: Home says when one has none, and the race can not start. The heat results keep the metres of every car, and a saved result says it was ranked by distance.</li>
        </ul>`
        },
        {
          id: 'heatraces',
          title: 'Heat races',
          note: 'How the heats are planned',
          body: `
        <ul>
          <li>A <b>rotation setup</b> takes its lanes from a track and its participants from a race setup's entry list (or drivers you pick). <b>Lane fairness</b> shows who races a lane too often or never, with Even out the lanes.</li>
          <li><b>How the heats are planned</b> has four choices: you choose the number of heats; <b>every driver races the same number of heats</b> (you say how many); <b>round robin</b>, where every driver meets every other driver (with <i>Give everyone the same number of heats</i> on, a few heats are added so nobody races less than the busiest driver); or <b>lane rotation</b>, where every driver races once in every lane. In every plan the lanes are shared as evenly as possible.</li>
          <li>To make the plan yourself, choose a <b>Rotation setup</b> in the race setup. Then the settings that plan the heats are not used.</li>
          <li><b>Who races together</b> can use the latest qualifying on the track: the fastest drivers together (the best heat last), or every heat with fast and slow drivers mixed.</li>
        </ul>`
        },
        {
          id: 'solo',
          title: 'Solo',
          note: 'Just you and one car, on any lane',
          body: `
        <ul>
          <li>Choose <b>Solo</b> as the kind of session in a race setup. On Home pick the driver, the car and the lane it <b>starts on</b>, then <b>Start solo</b>. Every lane counts laps, and it runs until you stop it, like a Free practice.</li>
          <li>Move the car to another lane and press <b>Switch lane</b>: the Track Call button, <b>Tab</b>, or the button on the race page. With <b>Which lane the car is on</b> set to <b>By itself</b>, SlotForge Stage follows the lane whose sensor sees the car. A lap never runs across a switch: the first crossing on the new lane starts a new lap.</li>
          <li>In the Layout Editor, set a widget's lane to <b>Followed</b>: in a Solo session it shows the lane the car is on (its best lap is the best on that lane); in other races it keeps its own lane.</li>
          <li>The results show your laps <b>by lane and car</b>, with the best and the average. To change car, stop (the session is saved) and start Solo again with the other car.</li>
        </ul>`
        },
        {
          id: 'swapseats',
          title: 'Swap Seats',
          note: 'The cars stay on their lane, the drivers move',
          body: `
        <ul>
          <li>In a heat race, set <b>The cars</b> (Race Setup, Heats) to <b>Swap Seats</b>. Every lane then has its own car for the whole race, and the drivers move from lane to lane, so they drive every car. The car is no excuse.</li>
          <li>On Home, <b>Lane cars</b> asks for the car of every lane; the participants have no car of their own. Every participant shows how many heats they race and how many of the cars that is. With <b>Every lane once</b> every driver drives every car once.</li>
          <li>Between the heats the line-up shows the car of every lane and who gets in. The saved race keeps the car of every lane with each heat, and the results show <b>Lane cars</b>: the laps, the best lap and who drove it, for every car. Each lap is saved with the car that drove it, so the car records stay right.</li>
          <li>Swap Seats does not go with a Multi-Class System. Teams work: one driver of the team in each heat.</li>
        </ul>`
        },
        {
          id: 'heatplan',
          title: 'Heat plan and break',
          note: 'See, change and time the heats',
          body: `
        <ul>
          <li>The <b>Heat plan</b> on Home has a card for every heat: the number is the lane, and under it stands who waits. <b>Shuffle again</b> makes another plan; the plan you see is the plan that is raced. To swap two drivers, drag one onto the other, or click a place and then another place (a free lane works too). A driver can not race twice in a heat. <b>Reset my changes</b> brings back the plan that was made; other participants or heat settings make a new plan.</li>
          <li>On the Race tab the <b>Heat list</b> shows every heat with its drivers by lane, the heat that is racing or next, and for a finished heat its winner and the points, laps or times. The <b>Heat List</b> widget shows it on the Live Race page, and the <b>Next Heat</b> widget shows only the drivers of the heat that comes next, with their lanes (before the start, while a heat is racing and between two heats, with the countdown of the break; "Race finished" after the last). <b>Print the heat list</b> (also on Home) makes a PDF sheet. The audio call <b>line-up</b> reads the drivers of the next heat.</li>
          <li><b>Break between heats</b>: with a number of seconds, the race counts down after each heat (the Race Info widget and the Live Race page show "next heat in 1:30"). <b>The start lights begin by themselves when the break is over</b>, off or on: off waits for Start; Start (Space) always starts the next heat at once, and Stop ends the race.</li>
        </ul>`
        },
        {
          id: 'rotation',
          title: 'Rotation setups',
          note: 'Make your own heat schedule',
          body: `
        <ul>
          <li>Under <b>Race Setup</b>, on the <b>Rotation Setups</b> tab, you make a heat schedule by hand: set the <b>Size</b> (up to 64 <b>participants</b>: <b>Add a participant</b> adds one, and the <b>×</b> in the list of names takes one out) and the <b>lanes</b>, then <b>drag</b> a participant onto a place (heat and lane), or click a participant and then a place. Drag a place onto another, or click two places, to swap them; drag a place back onto the participants to empty it, and a heat by its grip to move it. Each participant has a colour. Pick one to give it a name.</li>
          <li><b>Groups</b> put some participants in a heat at once. <b>Lock</b> keeps a heat where it is when you shuffle; the <b>⋯</b> button of a heat copies, empties or deletes it. The <b>Tools</b> menu has <b>Shuffle the heat order</b>, <b>Shuffle the lanes</b> and <b>Even out the lanes</b>, and <b>Start from a plan</b> (four plans) fills the heats for you. A warning can come with a button, such as one that adds a heat for participants who race none. Undo and Redo (Ctrl+Z, Ctrl+Y) take a change back.</li>
          <li>Choose the rotation in a race setup (<b>Rotation setup</b>, in Ends and winner). On the Home tab the participants are the rows (drivers, or teams when you set <b>The participants are</b> to Teams). Tick <b>Not here today</b> for anybody who does not come: the others stay in their places and an empty heat is left out. The track needs as many lanes as the rotation uses. <b>Pick the drivers by name</b> uses the rotation's names. Finals work as in every heat race.</li>
        </ul>`
        },
        {
          id: 'teams',
          title: 'Teams',
          note: 'Drivers who race together',
          body: `
        <ul>
          <li>On the <b>Teams</b> page of the Database you make a team: a name, a picture and its drivers, in the order they take their turn. A driver can be in more than one team. A driver who is deleted leaves his teams.</li>
          <li>On the <b>Home tab</b> a session with teams (heats whose participants are teams) has a <b>Team</b> on every lane; the driver is then one of the team. A session without teams has no Team choice. The <b>Team Name</b> and <b>Team Picture</b> widgets show the team of the lane (or one team you choose), {team} works in custom texts and audio calls, and the results get a Team column.</li>
          <li>The participants of a heat race can be <b>teams</b>: choose Teams in the race setup (<b>The heats are raced by</b>) or in the rotation setup (<b>The participants are</b>, which wins). On Home you choose a team and a car for each. In every heat one driver of the team drives: <b>in turn</b>, <b>by lot</b>, or the one you choose before the heat.</li>
          <li>A driver who is in two teams drives for one of them in a heat. The result has a row per team with the drivers who drove for it; every lap still counts for the driver who drove it.</li>
        </ul>`
        },
        {
          id: 'systemforms',
          title: 'Penalty systems in words',
          note: 'The form with a rail, in the colour of the system',
          body: `
        <ul>
          <li>The form of a <b>Penalty System</b> has the colour of its tab: yellow.</li>
          <li>At the top: the name and <b>Ready to use</b> (green) or <b>Give it a name</b> (amber). The note says what the system is, then reads it back to you <b>in plain words</b> while you type.</li>
          <li>All sections are on one page. The <b>rail</b> is its table of contents: a click scrolls there, and it shows where you are. A dot marks a change (red) or something missing (amber). Points and what they cost, Named penalties, and under <b>Only if you need it</b> Disqualification.</li>
          <li><b>Used by</b> lists the race setups that use the system. What is stored does not change, so every system opens as it was.</li>
        </ul>`
        },
        {
          id: 'heatresults',
          title: 'Heat results',
          note: 'How the heats add up',
          body: `
        <ul>
          <li><b>How the heats are added up</b> can be <b>Total</b> (all heats), <b>Average</b> (the <b>average per heat</b>, fair when drivers race a different number of heats) or <b>Best heats</b> (<b>only the best heats</b> of every driver). <b>Drop the worst heat</b> takes away each driver's worst heat. With points you can give <b>bonus points for the fastest lap</b> of a heat. <b>A tie is decided by</b> chooses between the other measure, the fastest lap, the most heat wins and the lowest total time.</li>
          <li><b>The overall winner is</b> follows how the heats are limited. <b>Heats of a time</b>: the most laps wins, then the lowest total time (when the cars are compared by distance: the furthest total distance, then the lowest total time). <b>Heats of laps or a distance</b>: <b>total time, then laps</b>: the lowest total of the finish times wins. Points are there for every kind of heat.</li>
          <li>A driver who did not finish a heat ranks below those who did, by laps, or, with <b>A heat that is not finished</b> on estimate, gets a finish time worked out from their own average lap. Setups from before 1.65.0 count what they counted.</li>
          <li>When something other than the standard is chosen, the race screen, the saved results and the PDF report say how the result was counted and show a <b>Result</b> column.</li>
        </ul>`
        },
        {
          id: 'heatfinals',
          title: 'Finals',
          note: 'A final A and a final B after the heats',
          body: `
        <ul>
          <li><b>Finals after the heats</b>: none, a final A, or a final B and a final A. The best drivers of the heat result race the final A, with as many drivers as the track has lanes. The final B is the next group (when at least two drivers are left) and races first. A final has its own length in laps or minutes (0 is as long as a heat).</li>
          <li><b>What the finals decide</b>: the final places (the heat result only decides who races in which final), or the result of the final is <b>added to the heat result</b>. It is not averaged or dropped. Either way the A final drivers stay above the B final drivers.</li>
          <li><b>Before a final</b> the race screen asks the drivers to choose their lanes, the best-placed driver first. The last driver gets the last free lane. <b>Pick the rest at random</b> and <b>Clear choices</b> help. The final does not start, also not by itself after a break, before every lane is chosen.</li>
          <li>The audio sets have two more calls, <b>next final</b> and <b>final finished</b>, and a <b>{final}</b> word.</li>
        </ul>`
        },
        {
          id: 'totaltime',
          title: 'Total time',
          note: 'How long a driver has been racing',
          body: `
        <ul>
          <li>The <b>Total Time</b> widget (Layout Editor, folder <b>Lap Times and Records</b>) shows how long a driver has been racing. It counts up from the start and stops when the car has finished: all its laps or its distance driven, or the time is up and the car has crossed the line. A car that is out keeps the time of its last lap, and a car that is still racing when the race is stopped has the time the race lasted.</li>
          <li><i>Time of</i> chooses this race or heat, all heats so far (the heats that are done plus the one that is racing, whatever lane the driver raced in) or both.</li>
          <li><i>Penalties</i> chooses the time the results count (with the time penalties and the corrections of the review) or the time on the clock.</li>
          <li>In a leaderboard row design it is a column like any other. The leaderboard's <b>Order by</b> has <i>Total time</i> for this race or heat and for all heats so far: the shortest time is on top, and the cars that are still racing, or are out, stay below the cars that finished.</li>
        </ul>`
        }
      ]
    ],
    [
      'Racing',
      [
        {
          id: 'start',
          title: 'Starting a race',
          note: 'Lights, flags and the first lap',
          body: `
        <ul>
          <li>A fresh install shows the <b>setup guide</b> on Home: track, drivers, cars, timing hardware (connect it right there), lanes and sensors, commentary, and a 3-lap test race. A page it sends you to has <b>Back to the guide</b>; App Settings, Updates and help starts it again.</li>
          <li>Press <b>Space</b> (or Start). The five lights come on one by one, then go out after a random time between the shortest and longest <b>Start Lights Off Timer</b> values. The race starts as the lights go out.</li>
          <li>Lights follow the racing flags: green while racing, yellow under yellow and red under a red flag.</li>
          <li><b>After a red flag</b> is either Start immediately or Countdown Timer. A red-flag interruption marks the affected lap invalid, so it cannot make a fastest lap or record.</li>
          <li><b>The first lap</b> either starts timing on the first crossing (Formation Lap) or lets the first trigger count as a lap.</li>
          <li>Track power and the Track Call button follow the behaviour chosen in Start and flags.</li>
        </ul>`
        },
        {
          id: 'screen',
          title: 'The race screen',
          note: 'Keys, buttons and the end of a race',
          body: `
        <ul>
          <li>The race screen shows the chosen timing layout; a different layout can go on a second screen. <b>Simulated cars</b> races without hardware.</li>
          <li>Keys: <b>Space</b> starts, pauses and resumes. <b>Y</b> yellow flag, <b>R</b> red flag, <b>S</b> stop (it asks once). <b>1 to 8</b> count a lap for that lane without hardware, <b>Shift + 1 to 8</b> send it into the pit, <b>Ctrl + 1 to 8</b> make a call from it.</li>
          <li><b>Full screen widgets</b> (or <b>F</b>) shows only the widgets, as large as the window allows. <b>Esc</b>, <b>F</b> or the <b>Exit full screen</b> button goes back.</li>
          <li>A race keeps running when you open another tab. A <b>Race</b> tab with a green dot takes you back to it. The keys above only work on the Race tab. Only one race can run at a time.</li>
          <li><b>Review laps</b> marks a lap invalid or deletes it during the race. After a race or heat <b>Director's Final Check</b> opens: review laps, disqualify, adjust race time, laps and championship points, then <b>Finalize</b>. <b>Your changes</b> lists every correction and what it did to the place (<b>Undo the last change</b>). A heat can be <b>run again</b>; <b>Delete the whole race</b> also deletes the heats already saved.</li>
          <li>The second screen, and the finished timing page, show the <b>Results Wall</b> Victory Spotlight until a new race starts. It celebrates the winner and compares the facts chosen in Customization.</li>
          <li>Coloured Race Director folders offer Track actions and lane cards.</li>
        </ul>`
        },
        {
          id: 'sectors',
          title: 'Sectors',
          note: 'Where a car that did not finish was last seen',
          body: `
        <ul>
          <li>When the lead car finishes and the race stops, or you stop the race, the cars that did not finish have driven different laps. With the same laps only the order they crossed the line is known. <b>Sectors</b> say more.</li>
          <li>Database, Tracks, the group <b>Sectors</b>: the <b>number of sectors</b> and, if you like, a name for each (separated by commas). <b>Sector 1 starts at the timing line</b>, and they follow in the order the cars drive them.</li>
          <li>In the review, before <b>Finalize results</b>, every car that did not finish has <b>Last seen in</b>: choose its sector. Of two cars with the same laps the one in the <b>later sector</b> ranks higher, but never above a car with more laps (in a race by distance: more distance).</li>
          <li>Two cars in the same sector: the small <b>arrows</b> put one ahead of the other. A car with no sector ranks behind those with one; with no sector chosen the order is as it was: who crossed the line first.</li>
          <li>The result keeps it: <i>11 + sector 3</i> in Results and Records and on the PDF.</li>
        </ul>`
        },
        {
          id: 'director',
          title: 'Race Director, flags and penalties',
          note: 'Control the race from anywhere',
          body: `
        <ul>
          <li>The <b>Race Director</b> page (Live Race tab) has Start, Pause, Yellow, Red and Stop, the calls and folders. It also works on a phone or tablet, behind a password.</li>
          <li>The standard view uses <b>lane cards</b>. In <b>Folders</b> view (App Settings, Race Director), open <b>Adjust</b>: pick a lane, then press the pads, <b>[+] value [−]</b>: penalty points, time, laps, championship points, also during the race. Undo takes the last one back. Values and layout: App Settings, Race Director.</li>
          <li><b>Penalty points</b> use the selected system’s consequence table: added time, deducted scoring laps, mandatory pit stops or a combination. The highest reached level sets the consequence. <b>Disqualification</b> controls the limits.</li>
          <li><b>Special penalties</b> are named buttons that add points and/or time, deduct scoring laps or require a pit stop. Older saved Drivethrough and Stop-and-Go rules retain their original behavior.</li>
          <li>A <b>call from a lane</b> raises the yellow flag and waits for the Race Director, who dismisses it or gives a penalty point.</li>
          <li>Start and flags chooses Track Call behavior; the retired Yellow flag setup fields are ignored.</li>
          <li>The Trackmate <b>Trackcall</b> button can raise the flags and switch the track power. You choose how in the race setup.</li>
        </ul>`
        },
        {
          id: 'lanecards',
          title: 'Lane cards',
          note: 'The Race Director, a card for each lane',
          body: `
        <ul>
          <li>The Race Director (race screen and Race Director page) has a <b>card for each lane</b>: the driver and the car, a chip that says how the car is doing (<i>All clear</i>, <i>+5 s</i>, <i>Disqualified</i>) and a pad for each of penalty points, time, laps and championship points that the race has. Two lanes: two cards with the log next to them. Three or four lanes: the log is a drawer (<b>Log</b>). A phone shows one lane: pick it above the card.</li>
          <li><b>[&minus;]</b> and <b>[+]</b> take off or add the <b>first (smallest) value</b> of the list of the pad: 1 point, 5 s, 1 lap and 1 championship point as the standard. Click the number for the other values and a field for any other amount (<b>Give</b>, <b>Take back</b> or Enter). The lists: App Settings, Race Director (a race setup can have its own).</li>
          <li><b>Undo</b> takes the last press back. <b>Penalty</b> gives a special penalty (it costs points).</li>
          <li>Everything works while the race runs or is paused, with the rules of the old folders. App Settings, Race Director, <b>Race Director view</b> brings the old folders back: <b>Adjust</b> and <b>Penalties</b>.</li>
        </ul>`
        },
        {
          id: 'ruleprofiles',
          title: 'Rule profiles',
          note: 'The rules of a drag race: tree, staging, fouls and who wins',
          body: `<ul><li>Make them in <b>Race Setup, Rule Profiles</b>. A race setup chooses one; a setup that chooses none races the <b>standard rules</b> (the Club default card, which you can copy but not change).</li><li><b>Start from a ready-made profile</b> (Home practice, Heads-up Pro tree, Sportsman bracket, Club index, Proxy test, Race Haven 1/24, Match race) or Copy one, then change what your club does differently.</li><li>The editor has the simple sections first (<b>Tree, Staging, Timing, Fouls, Winner &amp; ties</b>) and the rest under <b>Only if you need it</b> (<b>Lane choice &amp; byes, Power policy, Points</b>). <b>In plain words</b> says the whole profile as sentences and follows every change.</li></ul>`
        },
        {
          id: 'penaltytiers',
          title: 'Escalating pit penalties',
          note: 'What happens when more points are earned',
          body: `<ul><li>A higher points tier replaces any lower <b>unserved</b> tier with the new stop duration. It does not queue both durations.</li><li>A completed penalty remains served. Reaching a later tier then creates a new stop. Special Penalties keep their own separate stops and durations.</li><li>During an active stop, time already spent serving the pending tier counts toward its replacement. Service Stop's normal work timer does not erase penalty time.</li></ul>`
        },
        {
          id: 'championships',
          title: 'Championships',
          note: 'Rounds, sessions and a roster of drivers',
          body: `
        <ul>
          <li>Make one in <b>Race Setup, Championships</b>: the <b>rounds</b> (a name, a track and a date if you want) and the <b>sessions</b> of every round, each driven with one of your race setups. A new round starts with the sessions of the round before it.</li>
          <li>The kind of a session (Practice, Qualifying or Race) comes from its race setup. A race counts for 100%, 50% (a sprint) or no points.</li>
          <li>The <b>roster</b> holds the drivers, each with a team and the round he joins in.</li>
          <li>Every round has a <b>date</b> (picked; a date typed before is read). <b>The season</b> shows the rounds on a line with today. <b>Fill the dates</b> gives the rounds without one a date every week, 2 weeks or month; <b>Save the calendar (.ics)</b> makes a file for a phone or a calendar app.</li>
          <li>On <b>Home</b>, choose the championship in <b>Start a race</b>, under the name of the race setup (<b>None</b> is a normal race). Its card shows the round that is next and loads the next session with one click; <b>Another session</b> loads any other. It fills the race setup and the lanes, and nothing starts until you press <b>Start race</b>. Roster drivers come first in the driver boxes; others drive as guests.</li>
          <li>The race says <b>Counts for</b> the championship on Home, the race screen and in Results and Records. A session is driven when its race is saved.</li>
          <li>The points, the bonuses, the dropped results and the standings are in the next folder, <b>Championship points</b>.</li>
        </ul>`
        },
        {
          id: 'championshippoints',
          title: 'Championship points',
          note: 'Table, bonuses, drops, teams and standings',
          body: `
        <ul>
          <li><b>Points</b> in a championship (Race Setup, Championships) is the table: start from a ready-made one or <b>My own</b>, change any place and what the rest get. <b>One point per car beaten</b> needs none.</li>
          <li><b>Bonuses</b>: fastest lap (only in the first places you set), pole position (fastest in qualifying, if he starts) and a point for starting. A car that is out gets no points for its place.</li>
          <li><b>Dropped results</b> take away the worst rounds. <b>Teams</b> count the best drivers of a team, all of them, or no team standings. A tie goes to the most wins, the last round or the qualifying.</li>
          <li>A race at 50% (a sprint) gives half of the points, rounded as you choose. A driver not in the roster is a guest: no points, and the drivers behind move up (can be switched off).</li>
          <li>Finalize puts the points of a race in the standings (a second run of a session replaces the first). <b>Undo</b> takes them out, <b>Award these points</b> puts them back, and <b>Do not count this race</b> keeps the result but offers the session again on Home.</li>
          <li><b>Races of teams</b> (team heats) are scored: the team gets the points of its place once; its drivers the same, a share by laps, or nothing (a minimum share of laps).</li>
          <li>Results and Records, <b>Championships</b>: Drivers, Teams and Rounds, with <b>Export to PDF</b>. Home shows who leads ("Maria leads by 5") and the top five.</li>
          <li><b>Adjust points…</b> gives or takes points with a reason: in the standings, the <b>Adj.</b> column and the PDF.</li>
        </ul>`
        }
      ]
    ],
    [
      'Making it yours',
      [
        {
          id: 'custom',
          title: 'Customization',
          note: 'Layouts, results, audio and widgets',
          body: `
        <ul>
          <li><b>Layout Editor</b> makes the Timing Page/Race Screen and a separate Second Display. Drag, resize, align, layer, copy, Undo and Redo widgets for lap times, flags, speed and more.</li>
          <li><b>Leaderboard Editor</b> arranges row designs used by widgets and the Live Race Leaderboard grid.</li>
          <li><b>Race Results Screen</b> picks the look of the screen after a race.</li>
          <li><b>Results Wall</b> configures the finished-race <b>Victory Spotlight</b>: choose the large featured fact, optional supporting facts and a TV-size comparison chart. Laps, Total time driven, Gap to leader, Heat points and live Championship points are available when the race has them. For five or more results, choose either cards or <b>Victory Spotlight + leaderboard rows</b>, then choose a design made in the Leaderboard Editor. The winner stays featured and the complete classification—including first place—uses that row design. If the design is deleted, results safely return to cards.</li>
          <li><b>Audio sets</b> chooses what the race says. <b>Picture sets</b> stores picture sets for lights, flags and avatars; anything left empty is drawn by the app.</li>
          <li>An Avatar widget uses the driver's picture, then its lane avatar. Widget titles and values can align left, centre or right; the widget content scales to fit the available space.</li>
          <li><b>Widget Builder</b> composes values, icons, meters and standard widgets. Simple text and image widgets remain available.</li>
        </ul>`
        },
        {
          id: 'widgetworkshop',
          title: 'Widget Workshop',
          note: 'Where a widget is used, Add to a layout, Simple or Canvas, Play a race',
          body: `<ul>
          <li>The Widget Builder shows every widget as a card on a race screen, with <b>Used in</b>: the layouts and leaderboard rows that have it.</li>
          <li><b>Add to a layout…</b> puts the widget on a layout you choose (at the top left; a per-driver widget on the next lane that does not have it yet). Move it in the Layout Editor.</li>
          <li>When you save a widget that layouts use, it asks to <b>update</b> them: their copies take the new content and keep their place and size. Choose <b>Keep their copies</b> to leave them as they are.</li>
          <li><b>Simple / Canvas</b> beside Save: a simple text widget becomes a canvas with one text block, and a canvas with one text block becomes simple again.</li>
          <li>The preview shows all eight lanes in their colours. <b>Play a race</b> lets the sample values move like a real race: laps and lap times.</li>
          <li>A picture rule can have more conditions with <b>+ and…</b>: all of them must hold (a trophy when the position is 1 and more than 5 laps are done).</li>
        </ul>`
        },
        {
          id: 'widgetcomposer',
          title: 'Widget Builder',
          note: 'Content blocks, live preview and conditional states',
          body: `<ul>
        <li>Choose <b>New canvas widget</b> to start blank. The Starting point menu offers Driver Card, Timing Bar and Race Overview templates. Choose one lane or the whole race.</li>
        <li>Add values, text, pictures, icons, progress bars, rings, gauges or standard widgets. Drag blocks anywhere on the Free Canvas and resize using their handles. Click the preview or structure list to select a block. Rows, columns and grids remain available inside a group.</li>
        <li><b>Available values</b> expands into coloured, searchable groups. Choose a value directly or insert it into combined text. Missing numeric readings show a dash, not zero.</li>
        <li>States use the first matching rule. Match all or any conditions to hide a block, replace text, change an icon or its emphasis. The preview identifies the matching rule; hidden blocks stay outlined while editing.</li>
        <li>Test compact sizes, long names, pit stops and missing data. Preview samples never change a race. If the content is crowded, enlarge it or use fewer blocks.</li>
        <li>Save, then add from <b>My widgets</b>. Each layout receives an independent copy. Backgrounds, gradients, accents, borders, depth and text settings use the normal Layout Editor controls. The Builder saves content, not preview appearance.</li>
      </ul>`
        },
        {
          id: 'widgetfreecanvas',
          title: 'Widget Builder: arranging your canvas',
          note: 'Drag, resize, group, align and lock',
          body: `<ul>
        <li>Drag an element to move it. Eight handles resize its box; values and labels fit together inside it. Position and size use percentages, so your arrangement scales with the widget.</li>
        <li>Use <b>Snap</b> with a 1%, 2% or 5% grid, or choose guides only. Guides align edges and centres with the canvas and other elements. Hold Alt to bypass snapping.</li>
        <li>Shift-click or Ctrl-click sibling elements to select several. <b>Group selection</b> lets them move and resize together. Alt-click selects a child inside the selected group. <b>Ungroup</b> keeps their positions.</li>
        <li><b>Position &amp; size</b> provides exact left, top, width and height percentages. Alignment buttons use the canvas for one element, or the selection bounds for several.</li>
        <li>Use <b>Bring to front</b>, <b>Send to back</b>, Forward or Backward for overlapping content. Lock protects placement. Unlock a group and its children before ungrouping.</li>
        <li>With the canvas focused, arrows move 1 pixel; Shift-arrows move 10. Escape cancels a drag. Each completed gesture is one Undo step.</li>
      </ul>`
        },
        {
          id: 'widgetcomposeroptions',
          title: 'Widget Builder options',
          note: 'Component controls, rule limits and readable previews',
          body: `<ul>
        <li>Standard widget blocks keep their applicable settings: choose saved picture sets or teams, adjust size sliders, and position or zoom pictures. Their race warnings keep readable colours.</li>
        <li>Each block allows 12 rules, with up to eight conditions per rule. A message explains when the limit is reached; your existing rules remain intact.</li>
        <li>Long names wrap within their block. If a composition is crowded, the Builder explains this below the preview. Enlarge the widget or reduce its contents to keep values readable.</li>
      </ul>`
        },
        {
          id: 'charteditor',
          title: 'Chart Editor and chart widgets',
          note: 'Compare completed laps as the race unfolds',
          body: `
        <ul>
          <li>Open <b>Customization → Chart Editor</b> to create, name, save, duplicate or delete a chart design. It is separate from Layout Editor. Add <b>Charts → Race Chart</b> in Layout Editor and select that saved design; position and resize it like any widget.</li>
          <li><b>Lap Trend</b> plots completed laps. <b>Driver Comparison</b> compares the latest eligible value per driver with bars starting at zero. <b>Delta Trend</b> subtracts a reference: below zero is faster, above is slower.</li>
          <li>Choose lap time, best lap so far, average or median; all lanes, selected lanes or one lane. Average and median can use all eligible laps or a recent-lap window. History controls which completed lap numbers are visible, not the calculation window.</li>
        </ul>`
        },
        {
          id: 'chartstyles',
          title: 'Track, spread and distribution charts',
          note: 'Estimated motion and honest comparisons',
          body: `<ul>
          <li><b>Live Track</b> estimates progress between confirmed crossings. Choose direction, a recent median/average/last-lap or track-target reference, and up to 10 or 4 updates per second, or crossings only. Missing references stay at the line; overdue cars wait near it. Pits and finishes stop movement, red flags freeze it, and yellow flags continue timing. Hidden charts do no animation work; reduced motion uses crossings only. The editor preview is static. This schematic never creates laps or changes timing.</li>
          <li><b>Lap Time Spread</b> shows median and middle 50%, with fastest–slowest or 1.5 × IQR whiskers. Outlier dots are still valid laps. <b>Lap Distribution</b> uses shared bins and zero-based count or percentage axes; percentage helps compare unequal sample sizes. Bins widen automatically for extreme ranges.</li>
        </ul>`
        },
        {
          id: 'charthistory',
          title: 'Position history and lap heatmaps',
          note: 'Crossing order and pace across laps',
          body: `<ul>
          <li><b>Position History</b> shows recorded lap-count order at common race-clock crossings, with first at the top. It excludes penalties, review changes and sectors, so it is not final classification. Its history limit counts recent crossings across the selected drivers.</li>
          <li><b>Lap Heatmap</b> compares laps with the track target or each driver’s median over the selected history: blue faster, amber slower. Invalid or missing laps keep their original columns. Narrow widgets show fewer recent columns; the caption identifies the visible range. Turn lap labels off for a denser overview. All styles offer virtual-rival inclusion and lane selection.</li>
        </ul>`
        },
        {
          id: 'chartoptions',
          title: 'Chart references and appearance',
          note: 'Eligible laps, readable labels and shared designs',
          body: `
        <ul>
          <li>References use the current race track target, track record, each driver's personal best or a manual time in seconds. Missing references remain unavailable. Pit laps are optional; invalid, removed, red-flag and interrupted laps always stay out of statistics. Excluded laps appear as gaps and optional crosses.</li>
          <li>Lane colours follow the layout. Adjust point markers, line patterns, thickness and axis range. Fixed ranges report omitted values. Tiny widgets ask for more room instead of shrinking labels beyond readability. Long races reduce drawing detail while retaining statistical values and local extrema.</li>
          <li>Saving updates all widgets using that design, including the running race and second display. Duplicate a design for an independent variation. Deleting it leaves a clear prompt on linked widgets. Designs travel with layouts during export/import and complete backups. All chart settings are display-only.</li>
        </ul>`
        },
        {
          id: 'allinone',
          title: 'All-in-One widgets',
          note: 'Ready-made lane, timing, service, strategy and results cards',
          body: `
        <ul>
          <li>Open <b>Customization → Layout Editor → All-in-One</b>. Lane Card: driver, position, laps and gap. Timing Bar: current lap, gap and best legal lap. Driver Dashboard: both. A state (<b>In pits</b>, <b>Retired</b>, <b>Finished</b>) shows only while it applies.</li>
          <li><b>Choose what a card shows:</b> on Lane Card, Timing Bar, Driver Dashboard and Best Sectors every value has its own list under <b>Content → Values</b>. <b>Nothing</b> gives its room to the others.</li>
          <li>Race Overview is the race board: the flag (and the final lap and the finish), the laps or time to go, the leader and the fastest lap, every car on a progress line.</li>
          <li><b>Head to Head</b>: two drivers, the gap and who is closing. Cards follow the widget theme. Without a layout, a 2- or 4-lane track uses a built-in card layout.</li>
        </ul>`
        },
        {
          id: 'sectortimes',
          title: 'Sector times and Timing Colours',
          note: 'Sector widgets from the sector sensors of a SlotForge board',
          body: `
        <ul>
          <li>A <b>SlotForge Nano, Uno or Mega</b> with sector sensors (Timing Hardware: the sector parts of the wiring) splits every lap in three: sector 1 from the timing line to the first sensor, sector 2 to the second, sector 3 back to the line. The times appear when the car crosses the line; a sensor that missed the car leaves its sector empty.</li>
          <li><b>All-in-One</b>: <b>Sector Bar</b> (a lane: the three sectors of the lap being driven, with the sector in progress outlined and a bar against the driver's best of it; the last lap and its gap to the best), <b>Best Sectors</b> (a lane: the best of each sector, the ideal lap they add up to and how much is still to find) and <b>Sector Tower</b> (every car in race order with the sectors of its lap).</li>
          <li>The <b>Sectors</b> folder: <b>Sector 1, 2, 3</b> (the latest time of that sector), <b>Best Sector 1, 2, 3</b>, each on its own.</li>
          <li>The colours, as on a Grand Prix timing screen: <b>purple</b> the fastest of all in that sector, <b>green</b> the driver's own best, <b>yellow</b> slower. Too slow, invalid and removed laps never set a best. <b>Race states → Lap time colours</b> (the whole layout: <b>Widget appearance</b> in the top bar, <b>Timing Colours</b>): the theme's own shades, or your own four. The Driver Dashboard's last-laps bars and the Lap Times List's coloured lap use them too.</li>
          <li>The <b>Sectors</b> of a track in the Database are another thing: where a car that did not finish was last seen, chosen in the review.</li>
        </ul>`
        },
        {
          id: 'allinonesettings',
          title: 'All-in-One settings',
          note: 'Readable sizes, optional fields and system availability',
          body: `<ul>
          <li>Choose <b>Compact, Standard or Detailed</b>, then adjust optional fields individually. Selecting a preset resets those field choices and the values of the card. Avatar uses the driver's picture or the lane's standard avatar; car description comes from the car raced.</li>
          <li><b>Automatic</b> arrangement follows the card's shape: side by side in a strip, stacked when square or tall. Wide, Stacked and Compact are optional. Every value is as large as its part of the card allows, so fewer values are larger values; a narrow Driver Dashboard leaves the picture out. The card requests more room only when it cannot fit at your minimum size. These cards use the existing lane colours, stripes, rounded corners and border settings.</li>
          <li>Estimates need usable lap history. The cards are read-only and do not change race rules or hardware behavior.</li>
        </ul>`
        },
        {
          id: 'raceclockstyles',
          title: 'Race Clock styles',
          note: 'Original, Digital, Pit Wall and LED board',
          body: `<ul>
          <li>Select a Race Clock in the Layout Editor and open <b>Appearance → Clock style</b>. <b>Original</b> uses your normal text settings. <b>Digital</b> draws seven-segment alarm-clock digits with fixed spacing; no extra font is needed. <b>Pit Wall</b> separates the tenths and labels the race state. Small Pit Wall widgets show only the time. <b>LED board</b> shows glowing dots on its own black board.</li>
          <li>The <b>Start Lights</b> widget has a <b>Light style</b> under Appearance too: Original, Gantry, LED cluster, Light bar, Neon rings, Classic bulbs or Tower (stacked, for a tall widget), each in the colour of the race state.</li>
          <li><b>Follow flags</b>, under Content, defaults to green text while racing, yellow under a yellow flag and red under a red flag. Ready, paused and finished states use theme text. This takes priority over custom text colour and is independent of surface highlights. Turn it off to use your chosen text colour (LED board: red). Your background and accent remain unchanged; choosing Text + Border under Race-state colours also colours the border.</li>
          <li>Timed sessions count down by default. Disable the countdown to show elapsed time. Red flags still pause the engine's clock; changing a style never changes timing. Manual value sizing controls digit size, with fitting to the available space in the styles that draw their own digits. Older display layouts open as Pit Wall; Classic and Minimal open as Original.</li>
        </ul>`
        },
        {
          id: 'widgetfonts',
          title: 'Widget fonts',
          note: 'Bundled fonts and High Visibility',
          body: `<ul>
          <li>Select a widget in the Layout Editor and open <b>Title &amp; text → Fonts</b>. Choose separate title, value and supporting-text fonts and weights. <b>Follow layout</b> uses the defaults under the toolbar's <b>Widget appearance → Fonts</b>. Supporting text can follow the value font. Leaderboard Editor cells have font controls too.</li>
          <li>Inter, Barlow Condensed and Roboto Mono are bundled for offline use. <b>High Visibility fonts</b> chooses Inter Black for titles and values, with bold Inter for supporting details. It changes fonts only; use the existing sizing, spacing and contrast controls for further adjustments.</li>
          <li>Fonts apply to normal widgets, All-in-One cards and Builder content. Automatic and manual sizing still apply; text refits after fonts load. Enlarge crowded widgets to keep labels readable. Digital clock segments, icons and artwork keep their design.</li>
        </ul>`
        },
        {
          id: 'widgetlocalfonts',
          title: 'Installed widget fonts',
          note: 'This computer, second displays and font fallback',
          body: `<ul>
          <li><b>Browse installed fonts</b> lists this computer's font families when supported and permitted. With a selector focused, type a font name to find it. If browsing is unavailable, the bundled fonts remain available.</li>
          <li>Only the font name and requested weight are saved, never the local font file. A second window on this computer shares its fonts. A phone or another computer uses bundled Inter if the chosen font is missing. The saved selection is kept; its availability is shown in settings.</li>
          <li>Bundled fonts offer their available weights. Installed fonts use the closest weight provided by that family. Choose a bundled font for consistent lettering across different devices. Reset font overrides to follow the layout again; copying appearance does not copy fonts.</li>
        </ul>`
        },
        {
          id: 'widgetappearance',
          title: 'Widget appearance',
          note: 'Backgrounds, gradients, borders, accents and depth',
          body: `<ul>
          <li>Select a widget in the Layout Editor. <b>Content</b> chooses what it shows; <b>Look</b> controls its surface. Choose Solid, Gradient or None, then Theme, Lane colour or Custom. Choose the background colour first. The second colour of a gradient fades over that background. Opacity fades the whole surface; the text stays.</li>
          <li>Choose one of eight gradient directions, type an angle from 0 to 359 degrees, or reverse it. Zero points up, 90 right, 180 down and 270 left. Border and accent colours are independent: use a shade of the background, lane colour, custom colour or none. Accents can follow the top, left or right edge.</li>
          <li>The settings are in folders: <b>Arrange</b>, <b>Content</b>, <b>Text</b>, <b>Look</b>, <b>Effects</b>, <b>Race states</b> and <b>Saved styles</b>. Inside are subjects of one line that say how they are set; click one to change it. Seldom-used settings are under <b>More settings</b>. An amber dot marks what you changed; <b>Back to standard</b> undoes it for that subject. <b>Find a setting</b> searches them all, also by their older names.</li>
        </ul>`
        },
        {
          id: 'widgetoptionviews',
          title: 'Widget options and previews',
          note: 'Display styles, readable text and conditional settings',
          body: `<ul>
          <li>Content controls depend on the chosen display style.</li>
          <li>Automatic sizing fits the available space. Manual sizing adds an optional <b>Shrink to fit</b> switch. Text has a readable minimum; pictures yield space to words but retain a usable size. Enlarge a crowded widget or show fewer fields.</li>
          <li>Layout, row, chart and Builder previews use an isolated sample race and the same display calculations as live timing. They never change your current race. State-dependent choices only appear in the relevant situation: a pit colour needs a car in the pits. Saved chart and leaderboard designs control their content, including sorting and displayed places. Select a design or picture before expecting its content to appear.</li>
        </ul>`
        },
        {
          id: 'laphighlights',
          title: 'Lap Highlights',
          note: 'A short inward glow when a lap registers',
          body: `<ul>
          <li>In the Layout Editor, open <b>Widget appearance → Race states &amp; Lap Highlights</b> to set layout defaults. Select a widget and open <b>Race states → Flash at every lap</b> to override them. <b>Back to standard</b> clears just this subject.</li>
          <li>Enabled by default: white for a recorded lap, green for a personal best, purple for a track record. A track record wins over a personal best, so one lap gives one pulse. Personal bests use the driver's earlier eligible laps on this track, including saved records; virtual replays receive ordinary confirmation only.</li>
          <li>Choose surface illumination, inward border glow, or both; adjust intensity and duration. Lane colour can replace the ordinary pulse while retaining special colours for best laps and records. Preview buttons demonstrate the effect without creating a lap.</li>
        </ul>`
        },
        {
          id: 'laphighlightbehaviour',
          title: 'Which widgets and laps highlight?',
          note: 'Lane scope, records and saved layouts',
          body: `<ul>
          <li>Lane widgets, All-in-One cards and Builder widgets highlight together. Leaderboards highlight only the affected row; race-wide clocks and charts stay steady. Backgrounds, gradients, accent stripes, text sizing and fuel/tyre colours remain intact.</li>
          <li>A formation crossing or rejected sensor trigger does not flash. An accepted invalid or too-slow lap gets only ordinary confirmation, never a record highlight. Opening a display does not replay past highlights. Existing explicitly saved Lap Time record colours are retained until replaced here. The finished-lap value hold is still controlled separately under Content.</li>
        </ul>`
        },
        {
          id: 'widgetstatecolours',
          title: 'Widget race-state colours',
          note: 'Choose where ongoing warnings appear',
          body: `<ul>
          <li>Open <b>Race states → Warnings → What is coloured</b>. Choose <b>Background</b>, <b>Text</b> or <b>Text + Border</b>. Background keeps the original behaviour.</li>
          <li>The text choices preserve your background and gradient. The event colour temporarily overrides your custom text colour, with a lightness adjustment where needed for contrast. Text + Border also shows a visible state border, even if the normal border is off. Normal text and border styling return when the event ends.</li>
          <li>These choices use each widget's ongoing states; they do not create new alerts. Lap Highlights are controlled separately above. Gauges, badges and chart series keep their own meaning.</li>
          <li>Turn <b>Show race-state colours</b> off to disable these highlights. State badges, warning symbols and values remain visible. The Race Clock's separate Follow flags option still controls its digits. Set layout defaults in the toolbar's Widget appearance dialog or override individual widgets.</li>
        </ul>`
        },
        {
          id: 'widgettext',
          title: 'Widget text and sizing',
          note: 'Automatic or manual sizes, pictures and readable text',
          body: `<ul>
          <li><b>Title &amp; text</b> offers Automatic and Manual sizing. Manual can set the primary value, supporting text and labels on composite cards. Titles have their own size and alignment. Sizes use a layout 1000 units wide and scale with the display.</li>
          <li><b>Automatic</b> fits the available content area. Single values grow with the widget; lists and All-in-One cards reserve space for an enabled title. <b>Manual</b> keeps your chosen size, with optional <b>Shrink to fit</b>. Titles, values, supporting text and labels can be set as low as 6. The automatic minimum is measured in screen pixels; a smaller manual value is respected. Keep larger sizes for screens viewed from a distance.</li>
          <li><b>Lap Times List</b> keeps newest-first ordering, filling each column downwards. Content options let you set the space between rows, add extra space between columns, show a column divider, and highlight the newest row or display it in a separate latest-lap header. The header uses one of your selected laps; it does not duplicate it. The list fits as a group below its title.</li>
          <li>Long names and descriptions can wrap, fit on one line or shorten with an ellipsis. Picture, avatar and gauge size can be adjusted separately. Chart axes and specialised graphics retain their own content controls. Automatic contrast chooses text for the background; Theme and Custom are optional.</li>
        </ul>`
        },
        {
          id: 'widgetdefaults',
          title: 'Layout defaults and copying',
          note: 'Shared appearance with individual overrides',
          body: `<ul>
          <li>The toolbar's <b>Widget appearance</b> button sets defaults for this layout, including future widgets. Save defaults to apply them; Cancel discards the dialog changes. A widget's own setting wins. <b>Back to standard</b> in a widget's subject (Background, Border, Stripe…) clears only that subject's settings, so it follows the layout again.</li>
          <li><b>Copy the look</b> and <b>Paste the look</b> (Saved styles) transfer the whole look: theme, background, border, stripe, shape, fonts and text, glow, effects, slant, lap flash and colour rules. Between two widgets of the same kind their own colours and style go along too. Lane, place, size, title text and what is shown stay. Select several widgets to paste on all of them. Undo and Redo restore settings.</li>
          <li>Existing layouts retain their original styling until you change it. New Lane colour controls use the standard lane palette if no colour is saved. A global widget has no lane accent. Leaderboard row designs keep their own row controls; outer widget appearance is separate.</li>
        </ul>`
        },
        {
          id: 'widgetstyles',
          title: 'Saved widget styles',
          note: 'Reusable looks with independent copies or linked updates',
          body: `<ul>          <li><b>Saved styles</b> keep the whole look of a widget: theme, colours, border, shape, fonts and text, glow, effects and slant, and for widgets of the same kind their own colours and style. A style saved before version 2.11 keeps what it held; <b>Update linked widgets</b> or saving it again completes it. <b>Use it</b> applies a copy; <b>Use it and follow its changes</b> links, to update several widgets together. <b>Update linked widgets</b> replaces their appearance with the selected widget's appearance. Unlink keeps the current look. Styles belong to the layout and travel with its export; export/import a style separately to reuse it in another layout. Content, lane, position, decimals and rules never change.</li></ul>`
        },
        {
          id: 'widgetformat',
          title: 'Number formatting and spacing',
          note: 'Visible precision, text effects and content arrangements',
          body: `<ul>          <li><b>Numbers</b> (under Text) changes visible decimal places, fractional digit size, signs and unit placement. Original clocks also offer leading minutes. Numeric fields in All-in-One cards and lists can use it; driver names and chart axes are untouched. Digital and Pit Wall clocks retain their own formatting. Recorded timing precision and race calculations never change.</li>          <li><b>Text outline &amp; shadow</b> adds a thin outline or soft shadow to help lettering stand out. Choose its colour to suit the background. Advanced spacing can set each edge separately and adjust the gaps within All-in-One cards. Their Content options include compact arrangements and avatar beside/above the name or text only.</li></ul>`
        },
        {
          id: 'widgetrules',
          title: 'Custom appearance rules',
          note: 'Conditional colours and their priority',
          body: `<ul>          <li><b>My own rules</b> (under Race states) apply a colour to text, border, both, accent or background when a value matches. The first enabled matching rule wins: put a gap under 0.5 s above a gap under 1 s. Missing values do not match. A rule overrides ongoing state styling; Lap Highlights still pulse above it. Preview colour shows the selected effect without changing race data. Removing a rule restores the saved appearance.</li></ul>`
        },
        {
          id: 'layouteditor',
          title: 'Placing widgets',
          note: 'Snapping, the pink lines and Tidy to grid in the Layout Editor',
          body: `
        <ul>
          <li>A widget you drag <b>snaps</b> to the grid (5 units), to the edges of other widgets and to your guidelines. The magnet is small: it pulls from 3 units away. A <b>pink line</b> shows where an edge lines up exactly.</li>
          <li>Hold <b>Ctrl</b> (Cmd on a Mac) while you drag or resize to snap to the grid only, without the magnets. Untick <b>Snap to grid, widgets and guidelines</b> to move freely.</li>
          <li><b>Arrange</b> (side panel): type the exact place and size under <b>Position and size</b>. <b>Tidy to grid</b> moves every edge of the selected widgets to the nearest grid line, so widgets that touch keep touching. With nothing selected the button is <b>Tidy all widgets to the grid</b>. Undo puts them back.</li>
          <li>Select several widgets with Shift-click or a rectangle, or all with Ctrl+A. <b>Duplicate</b> makes copies for the next lane.</li>
          <li><b>Try it</b> (above the canvas, or on a layout's card) plays a sample race: the lights, laps, a yellow or red flag, a pit stop, the finish, with 2 to 8 cars, at 1× or 4×. Lanes the race does not have fade. Nothing is saved.</li>
          <li>A custom text with a word it does not know (<b>{lapsleft}</b> on a lane) is ringed in amber; the side panel says which word to use. The chip beside <b>Saved</b> lists the race setups that use the layout, and <b>Delete</b> asks what they use instead.</li>
        </ul>`
        },
        {
          id: 'arranging',
          title: 'Arranging several widgets',
          note: 'Align, spread out, one size, mirror and resize in the Layout Editor',
          body: `
        <ul>
          <li>Select several widgets (Shift-click, a rectangle, or Ctrl+A). In <b>Arrange</b> (side panel): <b>Align</b> to the selection (one widget aligns with the page), <b>Spread out evenly</b> across or down (three or more; the outer two stay) and <b>Width</b> and <b>Height</b> to give them all one size.</li>
          <li>A dashed frame with four corner handles shows round the selection. Drag a corner to <b>resize them all together</b>: every widget scales with the frame. It snaps like a single widget does (Ctrl: the grid only).</li>
          <li><b>Mirror</b>: <b>In the selection</b> swaps left and right inside the frame, <b>Flip top to bottom</b> does the same up and down, <b>Across the page</b> moves each widget to the other side of the middle of the page. Made copies for the next lane with <b>Duplicate</b>? Select them and mirror them across the page for a symmetrical layout.</li>
          <li><b>Layer</b> changes which overlapping widget is on top: bring it to the front or forward one layer, or send it backward or all the way to the back. Its shadows follow the same order on the timing page, second display and fullscreen view.</li>
          <li>Mirroring left to right also swaps left and right text alignment and flips the pictures that have a Mirror setting (slotcar picture, avatar, race flag).</li>
          <li>Each action is one step: <b>Undo</b> brings everything back.</li>
        </ul>`
        },
        {
          id: 'lanestyles',
          title: 'Lane colour styles',
          note: 'Full backgrounds or stripes on either edge',
          body: `
        <ul>
          <li>In the Layout Editor toolbar, <b>Lane colour style</b> selects <b>Full Widget</b>, <b>Top Stripe</b>, <b>Left Stripe</b> or <b>Right Stripe</b>. Existing layouts start with Full Widget.</li>
          <li>The stripe uses the lane's background colour from <b>Lane colours</b>. A lane set to Theme has no coloured stripe. Stripe widgets use a neutral theme background and text unless you chose custom widget colours.</li>
          <li>Select a widget and open <b>Appearance</b> for independent Background, Border colour and Accent colour settings. Choose Lane colour for the accent and select its edge. These explicit settings override the original lane treatment. Leaderboard row designs keep their own lane styling.</li>
          <li>Both leaderboard formats apply the treatment per lane row. Row-design status colours remain. Warnings, record flashes, flags and time's-up colours still work.</li>
          <li>Stripes are part of the widget frame: they follow its corners and transparency without covering text or pictures. The same styles show in the editor, race, fullscreen and shared Live Race pages. Save, copy, Undo and Redo preserve the choices.</li>
        </ul>`
        },
        {
          id: 'delta',
          title: 'Delta Timers',
          note: 'How far a lane is from another time',
          body: `
        <ul>
          <li>A folder of widgets in the Layout Editor: a time on the left and a badge on the right that shows how far a lane is from another time. Green with ▲ and a minus (▲ −0.045) is faster, red with ▼ and a plus (▼ +0.321) is slower. <b>Value and badge</b> can put them <b>top and bottom</b> instead: the time on top, the badge below it.</li>
          <li><b>What is compared</b>: a lane's value against theirs, its last lap against theirs, or its last lap against its own value. <b>Compare with</b>: a chosen lane, the leader, the fastest in the race, the track record or the session record.</li>
          <li><b>Left (or top) value shows</b>: this lane's own value (the standard), or the value it is compared with, for example lane 2's time. The badge always says how far this lane is from it.</li>
          <li>The look: a solid block or only an outline, the size of the whole badge, the thickness of the outline, bold and italic text, the arrow, the number of decimals and the three colours. The arrow and the number shrink by themselves to stay inside the badge when the widget is small or narrow.</li>
          <li>The Session Record and Track Record deltas always compare with that record, and show it on the left.</li>
          <li><b>Lap to Lap Delta</b> shows the last lap and how far it is from the lap before it (on lap 10 it shows lap 9, against lap 8). It needs two laps, so the badge is a dash until then. The time stays for the whole lap.</li>
        </ul>`
        },
        {
          id: 'audiobooth',
          title: 'Commentary Booth',
          note: 'The voice, presets, driver names and a sample race',
          body: `<ul>
          <li>An audio set opens on <b>The voice &amp; presets</b>: the voice, its speed and pitch, how drivers are called, and <b>Plays on</b> (which speaker plays the sound files, recorded names and ambient sounds; the voice itself plays on the speaker Windows uses). Type a sentence and press <b>Hear it</b>.</li>
          <li><b>How much it says</b>: Essential, Club and Broadcast as cards, with how many calls each has on and which one your set is closest to. Choosing one shows the calls that change before you apply it; your own sentences and recordings stay.</li>
          <li><b>Play a sample race</b> plays your set from the start to the winner in about a minute, and shows what was said.</li>
          <li><b>Driver names</b>: when the voice says a name wrong, write it as it sounds (Byorn for Bjorn), or record it (up to 4 seconds) or choose a sound file. A recording plays wherever the name is said in a race.</li>
          <li>The editor keeps its place when you change something.</li>
          <li>More voices: the app uses the voices Windows offers to programs (SAPI voices). The newer Natural and Neural voices of Windows are not offered to programs by Windows itself.</li>
        </ul>`
        },
        {
          id: 'audio',
          title: 'Audio calls',
          note: 'Choose, preview and tune race commentary',
          body: `
        <ul>
          <li>Create an <b>audio set</b> in Customization, Audio sets, then select it in Race Setup, Race UI and Audio. No audio keeps the race silent. Sound plays on the computer running the race.</li>
          <li>The side rail separates <b>Race Calls</b>, <b>Ambient Sounds</b> and <b>Voice &amp; Playback</b>. Race Calls has search, category and call selectors, plus Enabled, Disabled, Modified and New filters. Disabled calls remain editable.</li>
          <li><b>When to announce</b> contains thresholds. Selected lap times and summaries can be spaced out to avoid constant chatter.</li>
          <li><b>Message &amp; sound</b> offers Spoken message, Sound file or Sound, then speech. Choose a variation to edit its message, recording and conditions. Attach recordings up to 10 MB each. Existing recordings remain file-only unless changed. Eligible variations are chosen at random.</li>
          <li><b>Insert a value</b> lists compatible placeholders with definitions and examples. {pointsadded} means new penalty points; {pointstotal} means the total. Missing facts skip that variation; keep a simpler fallback.</li>
        </ul>`
        },
        {
          id: 'audioconditions',
          title: 'Audio conditions and playback',
          note: 'Fallbacks, profiles and repeat limits',
          body: `
        <ul>
          <li><b>Conditions</b> can select a driver, top places, lap time or gap. All conditions must match. Matching conditional variations take precedence over unconditional fallbacks. Preview call plays example text; Check conditions checks a labelled example event, not the live race.</li>
          <li><b>Minimum time between calls</b> applies per driver or to the whole call. Voice &amp; Playback sets the voice, volume, rate, two/three lap-time decimals and commentary expiry. Flags, start and session-end calls interrupt. Important service, penalty and result calls do not expire behind ordinary commentary. Playback diagnostics explains skipped messages.</li>
          <li>Essential, Club and Broadcast profiles preview which switches change before applying. Messages and recordings are kept. Optional new calls are off in existing sets until enabled; profiles are never applied automatically.</li>
          <li>Drivers can be called by name, nickname or callsign. Voice &amp; Playback includes <b>Voice report</b>, which lists voices available to the app. It can be copied for troubleshooting.</li>
        </ul>`
        },
        {
          id: 'audiocategories',
          title: 'Audio categories and values',
          note: 'Find announcements by their race purpose',
          body: `
        <ul>
          <li>Start &amp; session; Positions &amp; battles; Laps &amp; records; Progress &amp; milestones cover the racing commentary.</li>
          <li>Penalty Systems and Flags use their system colours. Race control, Results &amp; championship, Timing hardware and Multi-Class Racing cover decisions, awards, connection changes and the classes.</li>
          <li>Identity values include {driver}, {name}, {nickname}, {callsign}, {team} and {car}. Statistics include {averagelap}, {medianlap} and {gapleader}. Use the selected call's picker for availability; records, estimates and competition points need real data.</li>
        </ul>`
        },
        {
          id: 'audioevents',
          title: 'Audio service and result calls',
          note: 'Announcements that match race decisions',
          body: `
        <ul>
          <li>Timer mode announces readiness when the stop ends. Driver mode announces readiness when the car has returned to the sensor; driving off ends the stop even before the timer. Pit-exit holds still apply. Manual stops wait for the director, who can release at any time.</li>
          <li>Finish announcements are provisional. Results finalised and Confirmed winner follow successful saving. Championship calls follow actual points awards, and Championship winner waits until all rounds are decided. During a race, <b>Announce summary</b> requests driver and weather summaries.</li>
        </ul>`
        },
        {
          id: 'ambient',
          title: 'Ambient race sounds',
          note: 'Engines, pit crews and a crowd',
          body: `
        <ul>
          <li>The <b>Ambient sounds</b> tab contains effects for laps, pits, flags, results and more. Add your own sound files: no sounds are bundled, and a sound without a file stays silent.</li>
          <li>Ambient sounds use a separate channel. Voice &amp; Playback controls their master volume, maximum simultaneous effects and lowering them while a call plays. Retaining 35% of an 80% ambient volume gives 28% during calls; the volume example shows this.</li>
          <li>Each sound has Volume, Start after, optional conditions and multiple random files. Repeated effects can have a minimum interval. Confirmed winner has its own optional podium sting.</li>
          <li>Background loops have Fade in and Fade out. Optionally fade a loop to silence under red and resume it on green. Otherwise its existing start/end events apply.</li>
        </ul>`
        },
        {
          id: 'look',
          title: 'Look and feel',
          note: 'Themes, name, header picture and logo',
          body: `
        <ul>
          <li><b>App Theme</b>: choose a ready-made colour theme, or make your own colours.</li>
          <li><b>General</b>: type your own app name and welcome message, add a header picture to the Home tab (and choose which part of it shows), and add your club logo. <b>Display</b> makes the whole app bigger (100% to 200%) for reading from a distance; it does not change the widgets of your layouts. It also sets the <b>speed unit</b> of the tables, km/h or mph, and the <b>distance unit</b>: metres and kilometres, or feet and miles (a track is then typed in feet and inches; it stays saved in metres). <b>Depth</b> sets how much cards, buttons, folders and widgets stand up from the page: Flat (the plain look), Soft lift (the standard), Medium or Thick card. It covers the whole app, the Live Race pages and your widgets, and a see-through widget stays flat. Flat is lighter to draw, which can help on a slow computer such as a Raspberry Pi. <b>Pictures</b> sets how sharp the pictures you upload stay: Original (as uploaded, with transparency), High or Standard (smaller, for a lighter database).</li>
          <li>In the Layout Editor every widget has its own <b>Border</b> with <b>Colour of your own</b> (any colour you pick) and a <b>Border thickness</b> that grows and shrinks with the page like the text. Select several widgets to set them all at once.</li>
          <li><b>Racing Rules</b> is a tab of its own. Write the rules of your club there. They show on the Racing rules tile of the Live Race tab, also on phones.</li>
        </ul>`
        },
        {
          id: 'performance',
          title: 'Performance',
          note: 'Is the app slow? Measure it',
          body: `
        <ul>
          <li>Open <b>App Settings, Performance</b>. The report there updates every second while the folder is open: the frames a second the window draws, the slowest frame, how long a screen update takes, the CPU the app uses (window, graphics and the core of the app), how long the core was stuck, how long the race save takes, and whether the window is drawn by the graphics card or by the processor. On a Raspberry Pi it also shows the model, the temperature and the processor speed.</li>
          <li><b>Copy report</b> puts it on the clipboard, to paste in a message. It also names the widgets and the parts of a screen update that take the most time, the worst figures since the race started, a row every 30 seconds (does the app get slower during a race?), when the core was stuck and which windows are open (the Live Race tab is a second window). Switch the line on before the race starts; copy the report during the race or after it.</li>
          <li>Tick <b>Show the Performance line on the race screen</b> for a small line with the same figures under the buttons of the race screen. It is off to begin with, and costs a little itself.</li>
          <li>Nothing is measured while the folder is closed and the line is off. On a slow computer, <b>Depth</b> Flat (Look and feel) is lighter to draw, and so is the tickbox <b>Draw the changing text of each widget on its own layer</b> (on to begin with; the report says which look you have).</li>
        </ul>`
        }
      ]
    ],
    [
      'Connecting and sharing',
      [
        {
          id: 'live',
          title: 'Live Race',
          note: 'Follow the race on another screen',
          body: `
        <ul>
          <li>The Live Race tab follows the race that is running, with a tile per page: <b>Race timing</b>, <b>Leaderboard</b>, <b>Race results</b>, <b>Driver stats</b>, <b>Database</b> (read only), <b>Racing rules</b>, and the control page <b>Race Director</b>.</li>
          <li><b>Open on a second screen</b> puts the pages in a window for a TV: <b>Home</b> until a race starts. <b>Full screen</b> fills it.</li>
          <li>The <b>Race timing</b> page shows only the widget layout. Move the mouse or touch the screen to bring back the bar.</li>
          <li>The <b>Leaderboard</b> page is a grid: under <b>Customize</b> pick the number of columns and rows with the little squares, and choose a leaderboard for every cell (a row design or the classic table). A board can cover more cells and show only some places (5 to 8). <b>Order by</b> sorts a board by a value (best lap for a fastest laps board, laps, points, penalties), best or worst first. <b>Count over</b> set to <i>All heats and rounds so far</i> lets a heat race or championship board show all drivers in the overall order, with time, laps, best and average lap, points added up.</li>
          <li>The <b>Live Race</b> button in the top bar has its red light on while a race is on, and is greyed out with the light off when no race is running. It opens the pages either way.</li>
          <li>Only the Race Director page changes anything, so it looks different. On it the Calls come first, then the lane cards (see Lane cards).</li>
        </ul>`
        },
        {
          id: 'driverstats',
          title: 'Driver stats',
          note: 'One driver, in a grid of your own',
          body: `
        <ul>
          <li>The <b>Driver stats</b> page of Live Race shows one driver at a time: pick the lane at the top. It is a grid, like the Leaderboard page.</li>
          <li>Under <b>Customize</b> pick the grid with the little squares (up to 4 columns and 8 rows). Then pick a cell and choose what it shows. A cell can cover more columns and rows, and its label can be switched off.</li>
          <li>A cell can show the position, the laps, the last, best, average and median lap, the gap, the record lap, the speed, laps to go, the distance, the pitstop time, penalty points, the flag, the start lights, the points and the list of laps.</li>
          <li>A cell the race has nothing for (no penalty points, no distance) is left blank, and a row with nothing in it is left out, so a phone does not waste room.</li>
          <li>The grid you set on the computer is the <b>default for every device</b>. A phone that changes it keeps its own grid, and <b>Use the computer's layout again</b> gives it the computer's back.</li>
          <li>A phone also <b>remembers its lane</b>. Switch that off in Customize, under Remember my lane.</li>
        </ul>`
        },
        {
          id: 'network',
          title: 'Phones and tablets',
          note: 'Watch and control from the wifi',
          body: `
        <ul>
          <li>In <b>App Settings → Share the race</b>, tick <b>Share on my network</b>. An address and a QR code appear; scan the code with a phone or tablet on the same wifi.</li>
          <li>The browser shows the Live Race pages. It can only watch, apart from the Race Director page.</li>
          <li>Those two need the <b>password</b> you type in the same place. With no password they stay closed to other devices.</li>
          <li>The first time, Windows may ask whether the app may use the network: allow it on private networks. On a Mac the question is whether the app may accept incoming network connections: choose Allow.</li>
        </ul>`
        },
        {
          id: 'timingdesk',
          title: 'Timing Desk',
          note: 'What counts the laps, Connect & use, the lane order',
          body: `<ul>
          <li><b>App Settings › Timing Hardware › Overview</b> shows what counts the laps in a big card: connected or not, the lanes (from the track of the next race), and <b>Test the sensors</b>. Under it a card per lane lights up when a car crosses its sensor, with the last lap and the number of crossings.</li>
          <li><b>Test the sensors</b> (also on Home) asks for the lanes one at a time: when lane 3 lights lane 4, <b>Swap 3 and 4</b> fixes the order. It also checks the pit lane, the Track call button and the track power, and has <b>Connect</b> when the hardware is not connected.</li>
          <li>Every interface is a card. <b>Connect &amp; use</b> makes it the one that counts the laps and connects it (a remembered or plugged-in device connects by itself; else its Connection opens). Only one counts the laps at a time.</li>
          <li>An interface page has the same big card on top and its parts as tabs (Connection, Lane sensors, …). <b>Diagnostics</b> at the bottom shows the developer tools: raw data, the HID finder, sending bytes.</li>
          <li><b>Find the lane order</b> (the Trackmate, when connected): drive one car over the sensor of lane 1, then lane 2, and so on. SlotForge Stage says which lanes were swapped and fixes the order when you press Use this order.</li>
          <li><b>Forgotten devices</b> lists the USB devices you said are not timing hardware. <b>Ask again</b> lets SlotForge Stage offer them again when they are plugged in.</li>
        </ul>`
        },
        {
          id: 'hardware',
          title: 'Timing hardware',
          note: 'Trackmate, SlotForge boards, plugins and hardware status',
          body: `
        <ul>
          <li>App Settings, <b>Timing Hardware</b>: the Overview says what counts the laps: <b>None</b> (keys or simulated cars), the <b>Trackmate Interface</b>, <b>SlotForge Nano</b>, <b>Uno</b> or <b>Mega</b>, or a <b>Plugin interface</b>. One at a time: press <b>Connect &amp; use</b> on a card to make it the one in use; only that one connects by itself, counts race laps and shows on Home and the race screen (green: connected, red: not). If it is not connected, Start race asks whether to start anyway. Ticking <b>Use the virtual Nano</b> makes the Arduino Nano the one in use.</li>
          <li>Below that, Timing Hardware has a page per kind of hardware. On <b>Trackmate Interface</b> you connect the box by USB, check the sensors (the lights show which one is seen) and choose the lane of each. The <b>Track Call</b> light flashes green when its button is pressed, so you can check it without a race.</li>
          <li><b>Live monitor</b>: each lane's light and the time between two passes, and the Trackcall button, without a race. <b>Track power</b>: is the track on, a switch, and what a race does with it (set in the race setup).</li>
          <li><b>SlotForge Nano</b>, <b>Uno</b> and <b>Mega</b> are boards you build yourself (next folders).</li>
          <li>The Monitor shows what the box sends.</li>
          <li>No hardware? Use the number keys, or <b>Simulated cars</b>.</li>
        </ul>`
        },
        {
          id: 'arduino',
          title: 'SlotForge Nano and Uno',
          note: 'An Arduino Nano or Uno wired as in the setup guide',
          body: `
        <ul>
          <li>An Arduino Nano V3 or Uno R3 wired as in the guide's chapter <b>The Arduino Uno R3 or Nano V3 instead of the Mega</b>: the parts and the sketch of the SlotForge Mega, on fewer pins. Choose <b>SlotForge Nano</b> or <b>SlotForge Uno</b>, <b>Download the sketch</b>, upload it with the Arduino IDE (Arduino Nano or Arduino Uno), then <b>Find the Nano</b> or <b>Find the Uno</b>.</li>
          <li><b>Start from the guide</b>: 1 or 2 lanes is the guide's layout A (sectors and the start light bridge share D4-D7: one or the other); 3 to 8 lanes is layout B (track call, yellow flag and flag lights).</li>
          <li>The rest works as on the SlotForge Mega (next folder): Find a wire, Test, Save, and what the board does in a race.</li>
        </ul>`
        },
        {
          id: 'slotforgemega',
          title: 'The SlotForge Mega',
          note: 'An Arduino Mega wired as in the setup guide',
          body: `
        <ul>
          <li>An Arduino Mega wired as in the <b>Slotcar Timing Setup Guide</b>, with the SlotForge sketch (the same as SlotForge Nano and Uno). <b>Download the sketch</b>, upload it with the Arduino IDE (Arduino Mega or Mega 2560), then <b>Find the Mega</b>. No board? Tick <b>Use the virtual Mega</b>.</li>
          <li><b>Start from the guide</b>: the lanes and the parts you have fill in every pin. <b>Find a wire</b>: break a beam or press a button and its pin lights up; click a pin to change it. <b>Test</b> lights a lamp or pulls in a relay (Relay A powers the track: SlotForge Stage asks first). <b>Save to the Mega</b> keeps the layout on the board.</li>
          <li>A call cuts the track at once; then, as on a Trackmate, a lane call is a yellow flag and the central call follows <b>Track Call</b>, with the power as <b>Track power during Yellow / Red</b> says. The yellow button shows yellow until released. Flags raised in SlotForge Stage switch the same relays and lights.</li>
          <li>The start light counts down one red a second, all out for the start, then greens. While the central call is pushed in the track stays off. Three seconds without SlotForge Stage, the Mega stops the track.</li>
          <li><b>Pit stops on the sensor</b> (sketch 1.2.0 and later), as on a Trackmate: a car that stands on its finish-line beam for the pit hold time is in the pits. It serves a Drivethrough or Stop-and-Go penalty; the stop ends when the beam is clear. Stop with the car's body in the beam. An older sketch: use the Pit buttons.</li>
        </ul>`
        },
        {
          id: 'interfacepages',
          title: 'Interface pages',
          note: 'Side rails and settings folders',
          body: `<ul>
          <li>The side rail opens the matching folder. Open folders stay open while connection or pin information refreshes. On a narrow screen, the rail becomes a compact row of section buttons.</li>
        </ul>`
        },
        {
          id: 'timingplugins',
          title: 'Timing plugins',
          note: 'Connect a separately installed timing driver',
          body: `<ul>
        <li>Install a <b>.slotforge-plugin</b> in <b>App Settings → Plugins</b>. Review it and start it only if you trust its author. Third-party code has your operating-system access.</li>
        <li>In <b>Timing Hardware</b>, choose <b>Plugin interface</b> as the hardware in use. Open <b>Plugin Interface</b>, select the installed driver, map its channels to your lanes, then <b>Save settings</b> and <b>Connect</b>. Connection is explicit.</li>
        <li>Channels start at 0. Check covered and clear states in <b>Diagnostics</b>. Lap timing, minimum laps, pit sensors and track calls use the existing Race Setup rules.</li>
        <li>Driver settings are generated from the plugin. Disconnect and stop the plugin before editing them. Save, start it again in Plugins, then reconnect.</li>
        <li>Disconnection pauses racing under red. Reconnect the same version, settings and lane assignments; restart manually. Output writes require acknowledgement and are renewed while connected. Physical outputs still need a device failsafe.</li>
        <li><b>Simulation</b> is labelled clearly. Its test buttons affect a running race. Software tests do not establish real-device compatibility or timing accuracy.</li>
      </ul>`
        },
        {
          id: 'contentpacks',
          title: 'Content Packs and plugins',
          note: 'Share collections; manage trusted extensions',
          body: `<ul>
        <li>Open <b>App Settings → Content Packs</b>. Choose a <b>.slotforge-pack</b>, review its author and contents, then install. Packs contain existing layouts, widget compositions, charts, leaderboards, image/audio sets, colour palettes and supported Race System presets. Scripts, CSS, HTML and remote assets are rejected.</li>
        <li><b>Add to my content</b> imports editable copies with their dependencies. Find them in the usual editors. <b>Apply theme</b> changes your Custom palette only when you choose it.</li>
        <li>Disable or remove a pack to stop using its library. Existing copies, edits and applied themes remain. An update refreshes the library only; one previous version is available for rollback.</li>
        <li><b>Create and share</b> exports selected content and dependencies. Personal database links must be removed first. Export installed packs separately when backing them up; database backups contain your copied content, not the library. Pack changes are locked during a race and results review.</li>
        <li><b>Plugins</b> runs separately installed trusted JavaScript with settings, commands, logs and storage. Install a <b>.slotforge-plugin</b>, then explicitly start it. Code has your operating-system access; only start trusted plugins. Stop disables future automatic startup. Updates and rollback stay disabled. Timing drivers are available under Timing Hardware. See <b>Plugin widgets, pages and tools</b> for display features. See <b>Plugin race rules</b>.</li>
      </ul>`
        },
        {
          id: 'plugindisplays',
          title: 'Plugin widgets, pages and tools',
          note: 'Extend displays with separately installed code',
          body: `<ul>
        <li>Install and start a trusted <b>.slotforge-plugin</b> under <b>App Settings → Plugins</b>. Plugins are separate from the app and from data-only Content Packs.</li>
        <li>In the Layout Editor, open <b>Plugins</b> and add a <b>Plugin lane widget</b> or <b>Plugin race widget</b>. Choose the contribution under Content. Its own inputs appear below; ordinary fonts, backgrounds, borders, accents and scaling still apply.</li>
        <li>Previews use sample data. Main and second race screens use live data, refreshed at most twice a second. Network viewers receive display data only. A missing, disabled or failed plugin shows an explanation; saved layouts and inputs remain.</li>
        <li><b>Customization → Plugin Pages &amp; Tools</b> lists contributed pages and tools. Apply inputs to refresh a page. Run tool is explicit and unavailable during a race or results review. With no race open, pages label their sample data.</li>
        <li>Layout exports include the plugin reference and inputs, not executable code. Share and install the original plugin package separately. Display APIs do not change laps, scoring or race rules.</li>
      </ul>`
        },
        {
          id: 'pluginrules',
          title: 'Plugin race rules',
          note: 'Frozen calculations and competition bonuses',
          body: `<ul>
        <li>Install, configure and start a trusted rule plugin in <b>App Settings → Plugins</b>. Select it in <b>Race Setup → Race systems → Plugin race rules</b>. None keeps the built-in rules.</li>
        <li>Before racing, SlotForge validates and freezes the plugin's rule plan and settings. It can add time for valid laps and award competition-point bonuses. No plugin process is called at each sensor crossing.</li>
        <li>Raw lap times and records remain unchanged. Rule time is separate; the finalize page shows it. Invalidating or removing a lap removes its rule-time consequence.</li>
        <li>Bonuses add to heat/class or championship scoring, following eligibility and sprint/team rules. They do not replace the ordinary race winner rules.</li>
        <li>Saved races keep the program, version and fingerprint. Resume requires that exact installed package, then uses the saved plan without running plugin code again. Missing or changed dependencies block resume. Viewing saved results needs no plugin.</li>
      </ul>`
        },
        {
          id: 'transfer',
          title: 'Import, export and backup',
          note: 'Share items and keep a safe copy',
          body: `
        <ul>
          <li>App Settings, <b>Backups and storage</b>, <b>Backups</b>: the last backup and the next one, and <b>Your backups</b>: every backup (automatic, by hand, for safety) with what it holds and <b>Restore…</b>. A restore shows what is lost and first saves what you have now as a backup <b>Before a restore</b>.</li>
          <li><b>Back up now</b> takes a note (Before club night); backups by hand are never removed. Keep the folder on another drive or a USB stick.</li>
          <li><b>Export</b>: find and tick items; <b>Your file</b> lists them with what they use.</li>
          <li><b>Import</b> marks every item <b>New</b> or <b>Already here</b>: <b>Add a copy</b>, <b>Replace mine</b> or <b>Skip</b>. A backup is made first.</li>
          <li>Content Pack and plugin libraries are not in a backup: export packs separately.</li>
        </ul>`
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
