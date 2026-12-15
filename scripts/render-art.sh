#!/bin/sh
set -eu
for team in blue red; do
  "${BLENDER:-blender}" -b -t 6 --factory-startup -P scripts/rock.py -- "$team" 1024 "public/rock-$team.png"
  "${BLENDER:-blender}" -b -t 6 --factory-startup -P scripts/art.py -- "$team" 1024 "public/$team.png"
done
