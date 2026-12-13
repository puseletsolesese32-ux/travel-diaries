
/* =========================================
   1. APPLICATION SETUP
========================================= */

// This is the key used to save trips in browser storage.
const STORAGE_KEY = "travelDiariesTrips";

// Load previously saved trips.
let trips = [];

try {
    trips = JSON.parse(localStorage.getItem(STORAGE_KEY)) || [];
} catch (error) {
    console.error("Could not load saved trips:", error);
    trips = [];
}

// Keep track of the trip currently being edited.
let editingTripId = null;

// Store photos selected by the user.
let selectedPhotos = [];

// Store the interactive map and its markers.
let travelMap = null;
let mapMarkers = [];

// Get HTML elements.
const tripForm = document.getElementById("trip-form");
const tripList = document.getElementById("trip-list");
const emptyState = document.getElementById("empty-state");
const photoInput = document.getElementById("trip-photos");
const photoPreview = document.getElementById("photo-preview");
const formMessage = document.getElementById("form-message");

const tripTitleInput = document.getElementById("trip-title");
const destinationInput = document.getElementById("destination");
const countryInput = document.getElementById("country");
const startDateInput = document.getElementById("start-date");
const endDateInput = document.getElementById("end-date");
const notesInput = document.getElementById("trip-notes");


/* =========================================
   2. SAVE TRIPS IN LOCAL STORAGE
========================================= */

function saveTrips() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trips));
        return true;
    } catch (error) {
        console.error("Could not save trips:", error);

        showMessage(
            "Storage is full. Please use fewer or smaller photos.",
            "error"
        );

        return false;
    }
}


/* =========================================
   3. DISPLAY FORM MESSAGES
========================================= */

function showMessage(message, type = "success") {
    formMessage.textContent = message;

    formMessage.style.color =
        type === "error" ? "#b45c51" : "#3f6253";
}


/* =========================================
   4. COMPRESS UPLOADED PHOTOS
========================================= */

// Compress images before saving them.
// This helps reduce the amount of browser storage used.

function compressPhoto(file) {
    return new Promise((resolve, reject) => {

        const image = new Image();
        const imageURL = URL.createObjectURL(file);

        image.onload = () => {

            const canvas = document.createElement("canvas");

            const maximumSize = 1000;

            let width = image.width;
            let height = image.height;

            if (width > height && width > maximumSize) {
                height = Math.round(height * maximumSize / width);
                width = maximumSize;
            } else if (height > maximumSize) {
                width = Math.round(width * maximumSize / height);
                height = maximumSize;
            }

            canvas.width = width;
            canvas.height = height;

            const context = canvas.getContext("2d");

            context.drawImage(image, 0, 0, width, height);

            const compressedImage = canvas.toDataURL(
                "image/jpeg",
                0.75
            );

            URL.revokeObjectURL(imageURL);

            resolve(compressedImage);
        };

        image.onerror = () => {
            URL.revokeObjectURL(imageURL);
            reject(new Error("Could not process this image."));
        };

        image.src = imageURL;
    });
}


/* =========================================
   5. PHOTO UPLOAD AND PREVIEW
========================================= */

photoInput.addEventListener("change", () => {

    selectedPhotos = Array.from(photoInput.files);

    photoPreview.innerHTML = "";

    const existingTrip = trips.find(
        trip => trip.id === editingTripId
    );

    const existingPhotos = existingTrip
        ? existingTrip.photos || []
        : [];

    const totalPhotos = existingPhotos.length + selectedPhotos.length;

    if (totalPhotos > 8) {
        showMessage("You can save a maximum of 8 photos per trip.", "error");
        selectedPhotos = [];
        photoInput.value = "";
        displayPhotoPreviews(existingPhotos);
        return;
    }

    const validTypes = [
        "image/jpeg",
        "image/png",
        "image/webp"
    ];

    const invalidFile = selectedPhotos.find(file =>
        !validTypes.includes(file.type) || file.size > 8 * 1024 * 1024
    );

    if (invalidFile) {
        showMessage(
            "Please select JPG, PNG or WEBP images under 8MB each.",
            "error"
        );

        selectedPhotos = [];
        photoInput.value = "";
        displayPhotoPreviews(existingPhotos);
        return;
    }

    displayPhotoPreviews([
        ...existingPhotos,
        ...selectedPhotos.map(file => URL.createObjectURL(file))
    ]);

});

function displayPhotoPreviews(photos) {

    photoPreview.innerHTML = "";

    photos.forEach(photo => {

        const image = document.createElement("img");

        image.src = typeof photo === "string"
            ? photo
            : URL.createObjectURL(photo);

        image.alt = "Travel photo preview";

        photoPreview.appendChild(image);

    });
}


/* =========================================
   6. ADD A NEW TRIP OR UPDATE AN EXISTING ONE
========================================= */

tripForm.addEventListener("submit", async (event) => {

    event.preventDefault();

    const title = tripTitleInput.value.trim();
    const destination = destinationInput.value.trim();
    const country = countryInput.value.trim();
    const startDate = startDateInput.value;
    const endDate = endDateInput.value;
    const notes = notesInput.value.trim();

    // Check that the end date is not before the start date.
    if (endDate < startDate) {
        showMessage(
            "The end date cannot be before the start date.",
            "error"
        );
        return;
    }

    if (selectedPhotos.length + (
        editingTripId
            ? (trips.find(trip => trip.id === editingTripId)?.photos || []).length
            : 0
    ) > 8) {
        showMessage("You can save a maximum of 8 photos per trip.", "error");
        return;
    }

    const submitButton = tripForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;
    submitButton.textContent = "Saving your adventure...";

    try {

        // Convert uploaded photos into smaller images.
        const uploadedPhotos = await Promise.all(
            selectedPhotos.map(compressPhoto)
        );

        const existingTrip = trips.find(
            trip => trip.id === editingTripId
        );

        const savedPhotos = [
            ...(existingTrip?.photos || []),
            ...uploadedPhotos
        ];

        const tripData = {
            id: editingTripId || (
                window.crypto?.randomUUID
                    ? crypto.randomUUID()
                    : `trip-${Date.now()}`
            ),
            title,
            destination,
            country,
            startDate,
            endDate,
            notes,
            photos: savedPhotos
        };

        if (editingTripId) {

            // Update an existing trip.
            trips = trips.map(trip =>
                trip.id === editingTripId ? tripData : trip
            );

        } else {

            // Add a new trip.
            trips.unshift(tripData);

        }

        if (!saveTrips()) {
            return;
        }

        renderTrips();
        renderStatistics();
        renderGallery();
        renderMap();

        showMessage(
            editingTripId
                ? "Your adventure has been updated!"
                : "Your adventure has been saved!"
        );

        tripForm.reset();

        selectedPhotos = [];
        editingTripId = null;
        photoPreview.innerHTML = "";

        submitButton.textContent = "Save My Adventure →";

        setTimeout(() => {
            formMessage.textContent = "";
        }, 3500);

    } catch (error) {

        console.error("Error saving trip:", error);

        showMessage(
            "Something went wrong while saving your trip.",
            "error"
        );

    } finally {

        submitButton.disabled = false;

        submitButton.textContent = editingTripId
            ? "Update My Adventure →"
            : "Save My Adventure →";

    }

});


/* =========================================
   7. DISPLAY SAVED TRIPS
========================================= */

function renderTrips() {

    tripList.innerHTML = "";

    emptyState.style.display = trips.length === 0
        ? "block"
        : "none";

    trips.forEach(trip => {

        const card = document.createElement("article");
        card.className = "trip-card";

        const image = document.createElement("img");

        image.src = trip.photos?.[0] ||
            "https://images.unsplash.com/photo-1464822759023-fed622ff2c3b?auto=format&fit=crop&w=900&q=80";

        image.alt = `Travel memories from ${trip.destination}`;

        image.loading = "lazy";

        const content = document.createElement("div");
        content.className = "trip-card-content";

        const title = document.createElement("h3");
        title.textContent = trip.title;

        const location = document.createElement("p");
        location.className = "trip-location";
        location.textContent = `📍 ${trip.destination}, ${trip.country}`;

        const date = document.createElement("p");
        date.className = "trip-date";
        date.textContent = `${trip.startDate} — ${trip.endDate}`;

        const description = document.createElement("p");
        description.className = "trip-description";
        description.textContent = trip.notes || "No notes added yet.";

        const actions = document.createElement("div");
        actions.className = "trip-actions";

        const editButton = document.createElement("button");
        editButton.textContent = "✎ Edit";
        editButton.dataset.action = "edit";
        editButton.dataset.id = trip.id;

        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";
        deleteButton.className = "delete-button";
        deleteButton.dataset.action = "delete";
        deleteButton.dataset.id = trip.id;

        actions.append(editButton, deleteButton);

        content.append(
            title,
            location,
            date,
            description,
            actions
        );

        card.append(image, content);

        tripList.appendChild(card);

    });

}


/* =========================================
   8. EDIT AND DELETE TRIPS
========================================= */

tripList.addEventListener("click", event => {

    const button = event.target.closest("button[data-action]");

    if (!button) return;

    const tripId = button.dataset.id;
    const action = button.dataset.action;

    const trip = trips.find(item => item.id === tripId);

    if (!trip) return;

    if (action === "edit") {

        editingTripId = tripId;

        tripTitleInput.value = trip.title;
        destinationInput.value = trip.destination;
        countryInput.value = trip.country;
        startDateInput.value = trip.startDate;
        endDateInput.value = trip.endDate;
        notesInput.value = trip.notes || "";

        selectedPhotos = [];
        photoInput.value = "";

        displayPhotoPreviews(trip.photos || []);

        tripForm.querySelector(
            'button[type="submit"]'
        ).textContent = "Update My Adventure →";

        showMessage(
            "You are editing this adventure. Your existing photos will be kept."
        );

        document.getElementById("add-trip").scrollIntoView({
            behavior: "smooth"
        });

    }

    if (action === "delete") {

        const confirmed = confirm(
            `Are you sure you want to delete "${trip.title}"?`
        );

        if (!confirmed) return;

        trips = trips.filter(item => item.id !== tripId);

        if (!saveTrips()) return;

        if (editingTripId === tripId) {
            editingTripId = null;
            tripForm.reset();
            selectedPhotos = [];
            photoPreview.innerHTML = "";
        }

        renderTrips();
        renderStatistics();
        renderGallery();
        renderMap();

    }

});


/* =========================================
   9. DISPLAY TRAVEL STATISTICS
========================================= */

function renderStatistics() {

    const totalTrips = trips.length;

    const uniquePlaces = new Set(
        trips.map(trip =>
            `${trip.destination}, ${trip.country}`.toLowerCase()
        )
    );

    const totalPhotos = trips.reduce(
        (total, trip) => total + (trip.photos?.length || 0),
        0
    );

    document.getElementById("trip-count").textContent =
        totalTrips;

    document.getElementById("place-count").textContent =
        uniquePlaces.size;

    document.getElementById("photo-count").textContent =
        totalPhotos;

}


/* =========================================
   10. DISPLAY TRAVEL PHOTO GALLERY
========================================= */

function renderGallery() {

    const gallery = document.getElementById("memory-gallery");

    gallery.innerHTML = "";

    const allPhotos = trips.flatMap(trip => trip.photos || []);

    if (allPhotos.length === 0) {

        const message = document.createElement("p");

        message.className = "gallery-empty";

        message.textContent =
            "Your favourite travel photos will appear here.";

        gallery.appendChild(message);

        return;
    }

    allPhotos.forEach((photo, index) => {

        const image = document.createElement("img");

        image.src = photo;
        image.alt = `Travel memory ${index + 1}`;
        image.loading = "lazy";

        gallery.appendChild(image);

    });

}


/* =========================================
   11. INITIALISE LEAFLET MAP
========================================= */

function initializeMap() {

    if (typeof L === "undefined") {
        console.error("Leaflet could not be loaded.");
        return;
    }

    travelMap = L.map("travel-map").setView(
        [-29.0, 24.0],
        4
    );

    L.tileLayer(
        "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",
        {
            attribution:
                '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
            maxZoom: 19
        }
    ).addTo(travelMap);

    renderMap();

}


/* =========================================
   12. FIND DESTINATIONS ON THE MAP
========================================= */

// Search OpenStreetMap's free Nominatim geocoding service.

const locationCache = new Map();

async function findCoordinates(destination, country) {

    const searchText = `${destination}, ${country}`;

    const cacheKey = searchText.toLowerCase();

    if (locationCache.has(cacheKey)) {
        return locationCache.get(cacheKey);
    }

    try {

        const url = new URL(
            "https://nominatim.openstreetmap.org/search"
        );

        url.searchParams.set("q", searchText);
        url.searchParams.set("format", "jsonv2");
        url.searchParams.set("limit", "1");

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error("Location search failed.");
        }

        const results = await response.json();

        if (results.length === 0) {
            return null;
        }

        const coordinates = {
            latitude: Number(results[0].lat),
            longitude: Number(results[0].lon)
        };

        locationCache.set(cacheKey, coordinates);

        return coordinates;

    } catch (error) {

        console.error("Could not find location:", error);

        return null;

    }

}


/* =========================================
   13. ADD VISITED DESTINATIONS TO THE MAP
========================================= */

async function renderMap() {

    if (!travelMap) return;

    mapMarkers.forEach(marker => travelMap.removeLayer(marker));

    mapMarkers = [];

    const bounds = [];

    // Search for destinations one at a time.
    for (const trip of trips) {

        const coordinates = await findCoordinates(
            trip.destination,
            trip.country
        );

        if (!coordinates) continue;

        const marker = L.marker([
            coordinates.latitude,
            coordinates.longitude
        ]).addTo(travelMap);

        const popup = document.createElement("div");

        const heading = document.createElement("strong");
        heading.textContent = trip.destination;

        const details = document.createElement("p");
        details.textContent = trip.title;

        popup.append(heading, details);

        marker.bindPopup(popup);

        mapMarkers.push(marker);

        bounds.push([
            coordinates.latitude,
            coordinates.longitude
        ]);

        // Nominatim requests should be spaced out.
        await new Promise(resolve => setTimeout(resolve, 1100));

    }

    if (bounds.length === 1) {

        travelMap.setView(bounds[0], 10);

    } else if (bounds.length > 1) {

        travelMap.fitBounds(bounds, {
            padding: [40, 40],
            maxZoom: 10
        });

    }

}


/* =========================================
   14. MOBILE NAVIGATION
========================================= */

const menuToggle = document.getElementById("menu-toggle");

const navigationLinks = document.querySelector(".nav-links");

menuToggle.addEventListener("click", () => {

    const isOpen = navigationLinks.classList.toggle("show");

    menuToggle.setAttribute("aria-expanded", isOpen);

    menuToggle.textContent = isOpen ? "✕" : "☰";

});

navigationLinks.addEventListener("click", event => {

    if (event.target.closest("a")) {

        navigationLinks.classList.remove("show");

        menuToggle.textContent = "☰";

        menuToggle.setAttribute("aria-expanded", "false");

    }

});


/* =========================================
   15. INITIALISE THE APPLICATION
========================================= */

// Display existing trips when the website opens.

function initializeApp() {

    renderTrips();

    renderStatistics();

    renderGallery();

    initializeMap();

}

// Start the application.
initializeApp();
