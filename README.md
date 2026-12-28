# Packlist

WordPress plugin for packing lists: your own bags, groups (clothes, medicine, …) and items, with colours, shapes and emoji. The interface is in German.

## Install

1. `(cd .. && zip packlist/packlist.zip packlist/packlist.php packlist/app.js packlist/app.css)`, then upload it under Plugins → Add New → Upload.
2. Backend: menu **Packlisten**. Frontend: a page with the shortcode `[packlist]`.

A new installation is empty. Each user sees only their own lists and needs the role Contributor or higher. Visitors get a login link.

## Move the old Ecuador page

1. Open the old page in the browser where you ticked things off, click **Für WordPress sichern**.
2. In the plugin click **Importieren** and choose `packliste-ecuador.json`. Import always creates a new trip.

Do not commit that file: it contains health data.

## Data

Lists are stored as private posts of type `packlist` (post meta `_packlist_data`). Deleting the plugin keeps them.

## Test

`php tests/test.php`
