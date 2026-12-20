
import { useCallback, useEffect, useRef } from "react";

import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polygon,
  useMap,
  useMapEvents,
} from "react-leaflet";

import L from "leaflet";

import {
  getProjectStatusColor,
  getProjectStatusLabel,
} from "../utils/projectStatus";

import "leaflet/dist/leaflet.css";
import "leaflet-draw/dist/leaflet.draw.css";
import "leaflet-draw";

// --------------------------------------------------
// DEFAULT MAP SETTINGS
// --------------------------------------------------

const DEFAULT_CENTER = [20.5937, 78.9629];
const DEFAULT_ZOOM = 5;



// --------------------------------------------------
// CUSTOM PROJECT MARKER
// --------------------------------------------------

function createProjectIcon(status) {
  const color = getProjectStatusColor(status);

  return L.divIcon({
    className: "custom-project-marker",
    html: `
      <div style="
        width: 20px;
        height: 20px;
        background: ${color};
        border: 3px solid #ffffff;
        border-radius: 50%;
        box-shadow: 0 2px 8px rgba(0,0,0,0.45);
      "></div>
    `,
    iconSize: [20, 20],
    iconAnchor: [10, 10],
  });
}

const projectIcon = createProjectIcon("ongoing");

// --------------------------------------------------
// AREA CALCULATION
// --------------------------------------------------

function calculateAreaHectares(latLngs) {
  if (!Array.isArray(latLngs) || latLngs.length < 3) {
    return 0;
  }

  const earthRadius = 6378137;
  let area = 0;

  for (let i = 0; i < latLngs.length; i++) {
    const current = latLngs[i];
    const next = latLngs[(i + 1) % latLngs.length];

    const currentLat = (current.lat * Math.PI) / 180;
    const nextLat = (next.lat * Math.PI) / 180;

    const currentLng = (current.lng * Math.PI) / 180;
    const nextLng = (next.lng * Math.PI) / 180;

    area +=
      (nextLng - currentLng) *
      (2 + Math.sin(currentLat) + Math.sin(nextLat));
  }

  const areaSquareMeters = Math.abs(
    (area * earthRadius * earthRadius) / 2
  );

  return areaSquareMeters / 10000;
}

// --------------------------------------------------
// GEOJSON CONVERSION
// --------------------------------------------------

function polygonToGeoJSON(layer) {
  const latLngs = layer.getLatLngs();

  if (!Array.isArray(latLngs) || !latLngs.length) {
    return null;
  }

  const rings = latLngs.map((ring) => {
    const coordinates = ring.map((point) => [
      Number(point.lng),
      Number(point.lat),
    ]);

    if (coordinates.length < 3) {
      return [];
    }

    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];

    const isClosed =
      first[0] === last[0] &&
      first[1] === last[1];

    if (!isClosed) {
      coordinates.push([...first]);
    } else {
      coordinates[coordinates.length - 1] = [...first];
    }

    return coordinates;
  });

  if (
    rings.length === 0 ||
    rings.some((ring) => ring.length < 4)
  ) {
    return null;
  }

  return {
    type: "Polygon",
    coordinates: rings,
  };
}

// --------------------------------------------------
// GEOJSON TO LEAFLET COORDINATES
// --------------------------------------------------

function geoJSONToLatLngs(boundary) {
  if (
    !boundary ||
    boundary.type !== "Polygon" ||
    !Array.isArray(boundary.coordinates)
  ) {
    return null;
  }

  try {
    const rings = boundary.coordinates.map((ring) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        return null;
      }

      return ring.map((position) => {
        if (
          !Array.isArray(position) ||
          position.length < 2
        ) {
          throw new Error("Invalid polygon coordinate");
        }

        const longitude = Number(position[0]);
        const latitude = Number(position[1]);

        if (
          !Number.isFinite(latitude) ||
          !Number.isFinite(longitude) ||
          latitude < -90 ||
          latitude > 90 ||
          longitude < -180 ||
          longitude > 180
        ) {
          throw new Error("Invalid latitude or longitude");
        }

        return L.latLng(latitude, longitude);
      });
    });

    if (rings.some((ring) => !ring)) {
      return null;
    }

    return rings;
  } catch (error) {
    console.error("Unable to restore polygon:", error);
    return null;
  }
}

// --------------------------------------------------
// MAP CLICK HANDLER
// --------------------------------------------------

function MapClickHandler({ onLocationSelect }) {
  useMapEvents({
    click(event) {
      if (typeof onLocationSelect === "function") {
        onLocationSelect({
          latitude: event.latlng.lat,
          longitude: event.latlng.lng,
        });
      }
    },
  });

  return null;
}

// --------------------------------------------------
// MAP RESIZE HANDLER
// --------------------------------------------------

function MapSizeFixer() {
  const map = useMap();

  useEffect(() => {
    let timeoutId;

    const resizeMap = () => {
      map.invalidateSize();
    };

    const animationFrame = requestAnimationFrame(resizeMap);

    timeoutId = setTimeout(resizeMap, 300);

    let observer;

    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(resizeMap);
      observer.observe(map.getContainer());
    }

    window.addEventListener("resize", resizeMap);

    return () => {
      cancelAnimationFrame(animationFrame);
      clearTimeout(timeoutId);

      if (observer) {
        observer.disconnect();
      }

      window.removeEventListener("resize", resizeMap);
    };
  }, [map]);

  return null;
}

// --------------------------------------------------
// MAP CENTER UPDATER
// --------------------------------------------------

function MapCenterUpdater({ latitude, longitude }) {
  const map = useMap();

  useEffect(() => {
    const lat = Number(latitude);
    const lng = Number(longitude);

    if (
      latitude !== "" &&
      longitude !== "" &&
      Number.isFinite(lat) &&
      Number.isFinite(lng) &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180
    ) {
      map.flyTo([lat, lng], 14, {
        duration: 1,
      });
    }
  }, [latitude, longitude, map]);

  return null;
}

// --------------------------------------------------
// LEAFLET DRAW CONTROLS
// --------------------------------------------------

function DrawControls({ onBoundarySelect, boundary }) {
  const map = useMap();

  const drawnItemsRef = useRef(null);
  const callbackRef = useRef(onBoundarySelect);

  useEffect(() => {
    callbackRef.current = onBoundarySelect;
  }, [onBoundarySelect]);

  const boundaryKey = JSON.stringify(boundary ?? null);

  const updateBoundary = useCallback((layer) => {
    if (!layer) {
      callbackRef.current?.(null);
      return;
    }

    const latLngs = layer.getLatLngs();

    if (
      !Array.isArray(latLngs) ||
      !Array.isArray(latLngs[0]) ||
      latLngs[0].length < 3
    ) {
      callbackRef.current?.(null);
      return;
    }

    const areaHectares = calculateAreaHectares(latLngs[0]);
    const geoJSONBoundary = polygonToGeoJSON(layer);

    if (!geoJSONBoundary) {
      callbackRef.current?.(null);
      return;
    }

    const validRings = geoJSONBoundary.coordinates.every((ring) => {
      if (!Array.isArray(ring) || ring.length < 4) {
        return false;
      }

      const first = ring[0];
      const last = ring[ring.length - 1];

      return (
        first[0] === last[0] &&
        first[1] === last[1]
      );
    });

    if (!validRings) {
      console.error("Polygon ring is not closed.");
      return;
    }

    callbackRef.current?.({
      areaHectares: Number(areaHectares.toFixed(4)),
      boundary: geoJSONBoundary,
    });
  }, []);

  useEffect(() => {
    const drawnItems = new L.FeatureGroup();

    drawnItemsRef.current = drawnItems;
    map.addLayer(drawnItems);

    const drawControl = new L.Control.Draw({
      position: "topright",

      draw: {
        polygon: {
          allowIntersection: false,
          showArea: false,
          shapeOptions: {
            color: "#087f5b",
            weight: 3,
            fillColor: "#10b981",
            fillOpacity: 0.25,
          },
        },

        rectangle: false,
        circle: false,
        circlemarker: false,
        marker: false,
        polyline: false,
      },

      edit: {
        featureGroup: drawnItems,
        edit: {
          selectedPathOptions: {
            maintainColor: false,
            color: "#f59e0b",
            opacity: 0.9,
            fillColor: "#fbbf24",
            fillOpacity: 0.3,
          },
        },
        remove: true,
      },
    });

    map.addControl(drawControl);

    // Restore saved boundary
    const restoredBoundary = JSON.parse(boundaryKey);

    if (restoredBoundary) {
      const restoredLatLngs = geoJSONToLatLngs(restoredBoundary);

      if (restoredLatLngs) {
        const restoredPolygon = L.polygon(restoredLatLngs, {
          color: "#087f5b",
          weight: 3,
          fillColor: "#10b981",
          fillOpacity: 0.25,
        });

        drawnItems.addLayer(restoredPolygon);
      }
    }

    const handleCreated = (event) => {
      drawnItems.clearLayers();

      const layer = event.layer;
      drawnItems.addLayer(layer);

      updateBoundary(layer);
    };

    const handleEdited = (event) => {
      event.layers.eachLayer((layer) => {
        updateBoundary(layer);
      });
    };

    const handleDeleted = () => {
      if (drawnItems.getLayers().length === 0) {
        callbackRef.current?.(null);
      }
    };

    map.on(L.Draw.Event.CREATED, handleCreated);
    map.on(L.Draw.Event.EDITED, handleEdited);
    map.on(L.Draw.Event.DELETED, handleDeleted);

    return () => {
      map.off(L.Draw.Event.CREATED, handleCreated);
      map.off(L.Draw.Event.EDITED, handleEdited);
      map.off(L.Draw.Event.DELETED, handleDeleted);

      map.removeControl(drawControl);
      map.removeLayer(drawnItems);

      drawnItemsRef.current = null;
    };
  }, [map, boundaryKey, updateBoundary]);

  return null;
}

// --------------------------------------------------
// PROJECT DETAILS POPUP
// --------------------------------------------------

function ProjectPopup({ project, latitude, longitude }) {
  return (
    <div style={{ minWidth: "190px", fontSize: "13px" }}>
      <strong style={{ fontSize: "15px" }}>
        {project.name || "Unnamed Project"}
      </strong>

      <hr style={{ margin: "8px 0" }} />

      <p>
        <strong>Location:</strong> {project.location || "N/A"}
      </p>

      <p>
        <strong>State:</strong> {project.state || "N/A"}
      </p>

      <p>
        <strong>Ecosystem:</strong> {project.ecosystem || "N/A"}
      </p>

      <p>
        <strong>Area:</strong> {project.area ?? "N/A"} hectares
      </p>

      <p>
        <strong>Status:</strong>{" "}
        <span
          style={{
            color: getProjectStatusColor(project.status),
            fontWeight: "bold",
          }}
        >
          {project.status ? getProjectStatusLabel(project.status) : "N/A"}
        </span>
      </p>

      {project.description && (
        <p>
          <strong>Description:</strong> {project.description}
        </p>
      )}

      <p>
        <strong>Coordinates:</strong>
        <br />
        {latitude.toFixed(6)}, {longitude.toFixed(6)}
      </p>
    </div>
  );
}

// --------------------------------------------------
// MAIN PROJECT LOCATION MAP COMPONENT
// --------------------------------------------------

function ProjectLocationMap({
  latitude,
  longitude,
  onLocationSelect,
  onBoundarySelect,
  boundary = null,
  projects = [],
}) {
  const parsedLatitude = Number(latitude);
  const parsedLongitude = Number(longitude);

  const hasSelectedLocation =
    latitude !== "" &&
    longitude !== "" &&
    Number.isFinite(parsedLatitude) &&
    Number.isFinite(parsedLongitude) &&
    parsedLatitude >= -90 &&
    parsedLatitude <= 90 &&
    parsedLongitude >= -180 &&
    parsedLongitude <= 180;

  const mapCenter = hasSelectedLocation
    ? [parsedLatitude, parsedLongitude]
    : DEFAULT_CENTER;

  const selectedZoom = hasSelectedLocation ? 13 : DEFAULT_ZOOM;

  return (
    <div
      className="project-location-map"
      style={{
        width: "100%",
        height: "500px",
        minHeight: "400px",
        position: "relative",
        borderRadius: "12px",
        overflow: "hidden",
      }}
    >
      <MapContainer
        center={mapCenter}
        zoom={selectedZoom}
        scrollWheelZoom={true}
        style={{
          width: "100%",
          height: "100%",
          minHeight: "400px",
        }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />

        <MapSizeFixer />

        <MapClickHandler onLocationSelect={onLocationSelect} />

        <MapCenterUpdater
          latitude={latitude}
          longitude={longitude}
        />

        {/* Polygon drawing and editing for current project */}
        <DrawControls
          onBoundarySelect={onBoundarySelect}
          boundary={boundary}
        />

        {/* Selected project location */}
        {hasSelectedLocation && (
          <Marker
            position={[parsedLatitude, parsedLongitude]}
            icon={projectIcon}
          >
            <Popup>
              <div>
                <strong>Selected Project Location</strong>
                <hr />
                Latitude: {parsedLatitude.toFixed(6)}
                <br />
                Longitude: {parsedLongitude.toFixed(6)}
              </div>
            </Popup>
          </Marker>
        )}

        {/* Existing project markers and saved boundaries */}
        {projects.map((project) => {
          const lat = Number(project.latitude);
          const lng = Number(project.longitude);

          const hasCoordinates =
            project.latitude !== null &&
            project.latitude !== undefined &&
            project.longitude !== null &&
            project.longitude !== undefined &&
            project.latitude !== "" &&
            project.longitude !== "" &&
            Number.isFinite(lat) &&
            Number.isFinite(lng) &&
            lat >= -90 &&
            lat <= 90 &&
            lng >= -180 &&
            lng <= 180;

          const projectBoundary = geoJSONToLatLngs(project.boundary);

          const statusColor = getProjectStatusColor(project.status);

          const projectKey =
            project.project_id || project._id || project.name;

          return (
            <span key={projectKey}>
              {/* Project boundary */}
              {projectBoundary && (
                <Polygon
                  positions={projectBoundary}
                  bubblingMouseEvents={false}
                  pathOptions={{
                    color: statusColor,
                    weight: 3,
                    opacity: 0.9,
                    fillColor: statusColor,
                    fillOpacity: 0.18,
                  }}
                >
                  <Popup>
                    <ProjectPopup
                      project={project}
                      latitude={hasCoordinates ? lat : 0}
                      longitude={hasCoordinates ? lng : 0}
                    />
                  </Popup>
                </Polygon>
              )}

              {/* Project marker */}
              {hasCoordinates && (
                <Marker
                  position={[lat, lng]}
                  icon={createProjectIcon(project.status)}
                >
                  <Popup>
                    <ProjectPopup
                      project={project}
                      latitude={lat}
                      longitude={lng}
                    />
                  </Popup>
                </Marker>
              )}
            </span>
          );
        })}
      </MapContainer>

      {/* MAP LEGEND */}
      <div
        style={{
          position: "absolute",
          bottom: "18px",
          left: "12px",
          zIndex: 1000,
          background: "#ffffff",
          padding: "12px 14px",
          borderRadius: "10px",
          boxShadow: "0 2px 10px rgba(0,0,0,0.2)",
          fontSize: "12px",
          lineHeight: "1.8",
        }}
      >
        <strong style={{ display: "block", marginBottom: "5px" }}>
          Project Status
        </strong>

        {[
          ["Ongoing / Active", "#087f5b"],
          ["Planning / Pending", "#f59e0b"],
          ["Under Verification", "#2563eb"],
          ["Verified", "#7c3aed"],
          ["Completed", "#64748b"],
        ].map(([label, color]) => (
          <div
            key={label}
            style={{
              display: "flex",
              alignItems: "center",
              gap: "7px",
            }}
          >
            <span
              style={{
                width: "10px",
                height: "10px",
                borderRadius: "50%",
                background: color,
                display: "inline-block",
              }}
            />
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

export default ProjectLocationMap;
