% Classe de remplacement, uniquement pour vérifier la compilation hors Overleaf.
% Elle définit les mêmes commandes que ceri/sty/rapport.cls, avec une mise en page simplifiée.
% Ne PAS envoyer ce dossier ceri/ sur Overleaf : le projet Overleaf du CERI contient déjà la vraie classe.
\NeedsTeXFormat{LaTeX2e}
\ProvidesClass{ceri/sty/rapport}[2026/12/15 remplacement local]
\LoadClass[11pt,a4paper]{article}
\RequirePackage[T1]{fontenc}
\RequirePackage[utf8]{inputenc}
\RequirePackage[french]{babel}
\RequirePackage{csquotes}
\RequirePackage{lmodern}
\RequirePackage[table]{xcolor}
\RequirePackage{graphicx}
\RequirePackage{amsmath,amssymb}
\RequirePackage{subcaption}
\RequirePackage[algo2e,ruled,vlined,linesnumbered]{algorithm2e}
\RequirePackage{listings}
\RequirePackage[margin=2.5cm]{geometry}
\RequirePackage[backend=biber,style=numeric,sorting=none]{biblatex}
\RequirePackage{hyperref}
\definecolor{fgLightRed}{RGB}{232,176,176}
\definecolor{fgVeryLightRed}{RGB}{250,232,232}
\newcommand{\major}[1]{\def\@major{#1}}
\newcommand{\specialization}[1]{\def\@specialization{#1}}
\newcommand{\course}[1]{\def\@course{#1}}
\newcommand{\subcourse}[1]{\def\@subcourse{#1}}
\newcommand{\subtitle}[1]{\def\@subtitle{#1}}
\newcommand{\advisor}[2][Encadrement]{\def\@advisor{#1 : #2}}
\newcommand{\group}[1]{}
\newcommand{\dateUpdt}[1]{}
\newcommand{\affiliations}[1]{}
\newcommand{\summary}[1]{\def\@summary{#1}}
\renewcommand{\maketitle}{%
  \begin{center}
    {\large \@major \\ \@specialization \\ \@course\ -- \@subcourse}\par\vspace{1cm}
    {\LARGE\bfseries \@title}\par\vspace{2mm}
    {\large \@subtitle}\par\vspace{5mm}
    {\@author}\par\vspace{3mm}
    {\@advisor}\par\vspace{3mm}
    {\@date}
  \end{center}
  \begin{quote}\textbf{Résumé.} \@summary\end{quote}
  \tableofcontents\clearpage}
\newenvironment{beware}[1][Remarque]{\par\noindent\textbf{#1.} }{\par}
\newcommand{\MyBibliography}{\printbibliography}
