@echo off
echo.
echo  Publishing to darrencwj.github.io ...
echo  ----------------------------------------

call npm run build:posts
if errorlevel 1 (
  echo.
  echo  BUILD FAILED - nothing was committed. Fix the errors above and try again.
  pause
  exit /b 1
)

git add -A index.html content.js projects.js favicon.svg case-study-*.html case-study-*.js *-preview.svg images .gitignore posts scripts posts.css posts-nav.js post-*.html posts.html posts-index.js package.json package-lock.json
git diff --cached --quiet && (echo  No changes to publish. && pause && exit /b)

set /p MSG= Commit message (or press Enter for "update site"):
if "%MSG%"=="" set MSG=update site

git commit -m "%MSG%"
git push

echo.
echo  Done! Your site will be live in ~30 seconds at:
echo  https://darrencwj.github.io/
echo.
pause
