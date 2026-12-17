<?php
/*
 * Banter help (Help menu). Renders the plugin's README.md with Parsedown,
 * the same way fpp-after-hours builds its help page: a table of contents from
 * the headings, "back to top" links, and relative images served through
 * FPP's plugin file handler.
 */
if (!class_exists('Parsedown')) {
    require_once __DIR__ . '/Parsedown.php';
}

$fppBanterReadme = dirname(__DIR__) . '/README.md';
$fppBanterMd = is_file($fppBanterReadme) ? file_get_contents($fppBanterReadme) : "# Banter\n\nREADME.md is missing.";

$fppBanterParser = new Parsedown();
$fppBanterParser->setSafeMode(true);
$fppBanterHtml = $fppBanterParser->text($fppBanterMd);
// The page has its own title, so drop the README's top heading.
$fppBanterHtml = preg_replace('#<h1>.*?</h1>#s', '', $fppBanterHtml, 1);

// Relative images -> plugin.php?plugin=fpp-banter&file=<path>&nopage=1
$fppBanterHtml = preg_replace_callback('/<img src="([^"]+)"/i', function ($m) {
    $src = html_entity_decode($m[1], ENT_QUOTES);
    if (preg_match('#^(https?:)?//#i', $src) || strpos($src, 'data:') === 0) {
        return $m[0];
    }
    return '<img class="img-fluid border rounded" src="plugin.php?plugin=fpp-banter&amp;file=' . htmlspecialchars(ltrim($src, './'), ENT_QUOTES) . '&amp;nopage=1"';
}, $fppBanterHtml);

// Anchors + table of contents from the h2/h3 headings.
$fppBanterToc = array();
$fppBanterSeen = array();
$fppBanterHtml = preg_replace_callback('#<h([23])>(.*?)</h\1>#s', function ($m) use (&$fppBanterToc, &$fppBanterSeen) {
    $text = trim(strip_tags($m[2]));
    $slug = trim(preg_replace('/[^a-z0-9]+/', '-', strtolower(html_entity_decode($text, ENT_QUOTES))), '-');
    if ($slug === '') {
        $slug = 'section';
    }
    $base = $slug;
    for ($n = 2; isset($fppBanterSeen[$slug]); $n++) {
        $slug = $base . '-' . $n;
    }
    $fppBanterSeen[$slug] = true;
    $fppBanterToc[] = array('level' => (int) $m[1], 'slug' => $slug, 'text' => $text);
    return '<h' . $m[1] . ' id="banter-' . $slug . '" class="mt-4">' . $m[2]
        . ' <a href="#banterHelpTop" class="small text-decoration-none ms-1" title="Back to top"><i class="fas fa-arrow-up"></i></a></h' . $m[1] . '>';
}, $fppBanterHtml);

// Tables from markdown get Bootstrap styling and scroll on small screens.
$fppBanterHtml = str_replace('<table>', '<div class="table-responsive"><table class="table table-sm table-bordered">', $fppBanterHtml);
$fppBanterHtml = str_replace('</table>', '</table></div>', $fppBanterHtml);
?>
<div class="container-fluid px-0 banter-help" id="banterHelpTop">
    <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
        <h2 class="m-0">Banter Help</h2>
        <a class="btn btn-outline-primary" href="plugin.php?plugin=fpp-banter&amp;page=banter.php"><i class="fas fa-list"></i> Open Banter</a>
    </div>

    <?php if (count($fppBanterToc)) { ?>
    <nav class="card mb-3" aria-label="Contents">
        <div class="card-header fw-semibold">Contents</div>
        <div class="card-body">
            <ul class="mb-0">
            <?php foreach ($fppBanterToc as $t) { ?>
                <li class="<?php echo $t['level'] === 3 ? 'ms-3' : ''; ?>">
                    <a href="#banter-<?php echo $t['slug']; ?>"><?php echo $t['text']; ?></a>
                </li>
            <?php } ?>
            </ul>
        </div>
    </nav>
    <?php } ?>

    <div class="banter-help-body">
        <?php echo $fppBanterHtml; ?>
    </div>
</div>
