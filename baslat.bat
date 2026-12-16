@echo off
title Indirici
cd /d "%~dp0"
rem Siteler sik degisiyor, eski yt-dlp bozulur; internet yoksa bu adim atlanir
python -m pip install --user -q -U --disable-pip-version-check --no-warn-script-location "yt-dlp[default,curl-cffi]" gallery-dl
python sunucu.py
pause
