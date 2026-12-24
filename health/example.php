<?php // Copy this file, then count what matters on your website. Read only; print a line starting with WARN for anything wrong.
$free = disk_free_space(getenv('HOME')) / 1e9;
echo 'free space: ', round($free, 1), " GB\n";
if ($free < 1) echo "WARN less than 1 GB free\n";
