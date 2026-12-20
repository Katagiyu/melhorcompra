@echo off
rem Coleta os panfletos do Instagram e le com o Gemini (tudo de uma vez).
rem Serve para agendar no Agendador de Tarefas do Windows.
cd /d "%~dp0"
python coleta.py >> log.txt 2>&1
