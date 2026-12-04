<?php
// SyiMeet Production Entry Point for Apache / CWP / Shared Hosting
$distFile = __DIR__ . '/dist/index.html';
$rootFile = __DIR__ . '/index.html';

if (file_exists($distFile)) {
    // 1. Standard deployment: entire project uploaded with dist/ folder
    header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
    header("Cache-Control: post-check=0, pre-check=0", false);
    header("Pragma: no-cache");

    $content = file_get_contents($distFile);
    $ver = time();
    // Re-route ./assets/ to ./dist/assets/ and add cache busting
    $content = preg_replace('/(src|href)=["\'](\.\/)?assets\/([^"\']+)["\']/i', '$1="./dist/assets/$3?v=' . $ver . '"', $content);
    echo $content;
} elseif (file_exists($rootFile) && realpath($rootFile) !== realpath(__FILE__)) {
    // 2. Direct extraction: contents of dist/ placed directly in web root
    header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
    header("Cache-Control: post-check=0, pre-check=0", false);
    header("Pragma: no-cache");

    $content = file_get_contents($rootFile);
    $ver = time();
    $content = preg_replace('/(src|href)=["\'](\.\/)?assets\/([^"\']+)["\']/i', '$1="./assets/$3?v=' . $ver . '"', $content);
    echo $content;
} else {
    http_response_code(503);
    echo "<!DOCTYPE html><html><head><meta charset='utf-8'><title>SyiMeet</title><style>body{background:#0b0f17;color:#f8fafc;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;}.c{background:#131826;padding:32px;border-radius:16px;text-align:center;max-width:440px;}</style></head><body><div class='c'><h2 style='color:#3877ff;'>SyiMeet Production Build Required</h2><p style='color:#94a3b8;'>Please upload the <code>dist/</code> directory or run <code>npm run build</code> before launching.</p></div></body></html>";
}
?>
