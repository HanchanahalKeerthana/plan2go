# Photography for Plan 2 Go

Drop your photographs into these folders using the filenames below. Nothing else needs to change:
every image slot already points at these paths and shows a designed placeholder until the file exists.
Use JPG (or replace the extension in the HTML). Landscape photos, around 1920px wide for hero/featured and 1200px for the rest, keep pages fast.

hero/
  travel-hero.jpg          Landing hero. Wide landscape, mountains/ocean/forest, darker top edge works best.
destinations/
  mountains.jpg  beach.jpg  forest.jpg  desert.jpg  heritage-city.jpg      Discover strip and category tiles
  featured-1.jpg featured-2.jpg featured-3.jpg featured-4.jpg              Featured destinations
trips/
  trip-1.jpg trip-2.jpg trip-3.jpg                                         Itinerary preview, My Trips, dashboard
community/
  post-1.jpg ... post-8.jpg                                                Community wall and feed
profiles/
  default-avatar.jpg                                                       Used when a user has no photo
  traveller-1.jpg traveller-2.jpg traveller-3.jpg                          Companion section samples
general/
  intro-1.jpg intro-2.jpg intro-3.jpg                                      Introduction layered stack
  cta-background.jpg                                                       Call-to-action background

Additional slots used by the application pages
---------------------------------------------
destinations/<slug>.jpg      One photo per destination, used on Discover, destination pages, trip cards and itineraries.
                             Slugs: bengaluru hubballi mysuru hampi gokarna coorg chikmagalur goa munnar kochi varkala
                                    ooty jaipur udaipur jaisalmer manali spiti-valley
                             New destinations added to the database use their slug the same way.
general/auth-side.jpg        Side image on the login and register pages.
profiles/default-avatar.jpg  Shown for users without a photo (user uploads go to uploads/profiles/, not here).
community/post-1.jpg ... 8   Sample community posts created by `node db/seed.js`.
                             Photos uploaded by users are stored in the top-level uploads/ folder, not here.

If a file is missing the page simply shows its designed placeholder, so nothing breaks while you add photos.
