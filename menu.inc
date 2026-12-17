<?php
# Banter menu entries - at most one per menu area (PLUGIN_GUIDELINES 9.1).
# FPP sets $plugin (this plugin's folder) and $menu (the area being drawn).
$menuEntries = array(
    array('text' => 'Banter', 'type' => 'content', 'page' => 'banter.php', 'wrap' => 1),
    array('text' => 'Banter', 'type' => 'help', 'page' => 'help/banter.php', 'wrap' => 1),
);

foreach ($menuEntries as $entry) {
    if ($entry['type'] != $menu) {
        continue;
    }
    $nopage = (isset($entry['wrap']) && $entry['wrap'] == 0) ? '&nopage=1' : '';
    printf("<li><a href='plugin.php?plugin=%s&page=%s%s'>%s</a></li>\n",
        $plugin, $entry['page'], $nopage, $entry['text']);
}
?>
