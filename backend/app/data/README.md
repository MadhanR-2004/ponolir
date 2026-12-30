# pincodes.csv

Every pincode of India with its city, state and the positions of its post offices (`latitude:longitude`, to about 100 metres). `app/services/places.py` reads it. It is a file and not a table because nobody edits it.

It was made in December 2026 from the India Post directory of December 2021, as published in the R package [IndiaPIN](https://github.com/harshvardhaniimi/IndiaPIN) (MIT licence, copyright 2022 Harshvardhan). Changes: one line for each pincode, wrong positions, a test entry and the army pincodes (9…) removed, and city names that people use, for example Bengaluru for "Bengaluru Urban" and Chennai for every pincode that starts with 600.

A pincode that is newer than the file is still accepted in an address. The customer then types the city and state.
