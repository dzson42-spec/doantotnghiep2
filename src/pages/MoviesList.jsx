import React, { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { getStoredMovies, initialMovies, isVietnameseMovie } from "../data/mockData";
import MovieCard from "../components/MovieCard";
import "./MoviesList.css";

const MoviesList = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const search = searchParams.get("search") || "";
  const urlStatus = searchParams.get("status");
  const urlCountry = searchParams.get("country");

  const filter =
    urlStatus === "showing" || urlStatus === "upcoming" ? urlStatus : "all";
  const countryFilter =
    urlCountry === "vietnam" || urlCountry === "international" ? urlCountry : "all";
  const [genreFilter, setGenreFilter] = useState("all");
  const [moviesList, setMoviesList] = useState(getStoredMovies);

  const handleStatusChange = (nextStatus) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextStatus === "all") nextParams.delete("status");
    else nextParams.set("status", nextStatus);
    setSearchParams(nextParams);
  };

  const handleCountryChange = (nextCountry) => {
    const nextParams = new URLSearchParams(searchParams);
    if (nextCountry === "all") nextParams.delete("country");
    else nextParams.set("country", nextCountry);
    setSearchParams(nextParams);
  };

  useEffect(() => {
    const handleMovies = () => setMoviesList(getStoredMovies());
    window.addEventListener("moviesChange", handleMovies);
    const handleStorage = (e) => {
      if (!e.key || e.key === "cinevite_movies") handleMovies();
    };
    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("moviesChange", handleMovies);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  const safeMovies = Array.isArray(moviesList) && moviesList.length > 0 ? moviesList : initialMovies;

  const genres = [
    ...new Set(
      safeMovies.flatMap((movie) => {
        if (!movie) return [];
        if (Array.isArray(movie.genre)) return movie.genre;
        return (movie.genre || "").split(", ").filter(Boolean);
      })
    ),
  ].sort();

  const filteredMovies = safeMovies.filter((m) => {
    if (!m || !m.title) return false;
    const q = search.trim().toLowerCase();
    const castStr = Array.isArray(m.cast) ? m.cast.join(", ") : m.cast || "";
    const genreStr = Array.isArray(m.genre) ? m.genre.join(", ") : m.genre || "";
    const matchesSearch =
      !q ||
      m.title.toLowerCase().includes(q) ||
      (m.director || "").toLowerCase().includes(q) ||
      genreStr.toLowerCase().includes(q) ||
      castStr.toLowerCase().includes(q);
    const matchesFilter = filter === "all" || m.status === filter;
    const isViet = isVietnameseMovie(m);
    const matchesCountry =
      countryFilter === "all" ||
      (countryFilter === "vietnam" && isViet) ||
      (countryFilter === "international" && !isViet);
    const matchesGenre = genreFilter === "all" || genreStr.includes(genreFilter);
    return matchesSearch && matchesFilter && matchesCountry && matchesGenre;
  });

  const pageTitle = search
    ? `Kết quả tìm kiếm cho "${search}"`
    : countryFilter === "vietnam"
      ? "Phim Việt Nam"
      : countryFilter === "international"
        ? "Phim Quốc Tế"
        : "Danh Sách Phim";

  return (
    <div className="movies-page container">
      <div className="movies-header">
        <div>
          <h1 className="page-title">{pageTitle}</h1>
          <p className="movies-count" style={{ color: "hsl(var(--color-text-secondary))", marginTop: "0.35rem", paddingLeft: "1rem" }}>
            Hiển thị {filteredMovies.length} bộ phim
          </p>
        </div>

        <div className="filters-toolbar">
          <div className="filter-group">
            <button
              className={`filter-btn ${filter === "all" ? "active" : ""}`}
              onClick={() => handleStatusChange("all")}
            >
              Tất cả
            </button>
            <button
              className={`filter-btn ${filter === "showing" ? "active" : ""}`}
              onClick={() => handleStatusChange("showing")}
            >
              Đang chiếu
            </button>
            <button
              className={`filter-btn ${filter === "upcoming" ? "active" : ""}`}
              onClick={() => handleStatusChange("upcoming")}
            >
              Sắp chiếu
            </button>
          </div>

          <div className="filter-group" aria-label="Lọc theo quốc gia">
            <button
              className={`filter-btn ${countryFilter === "all" ? "active" : ""}`}
              onClick={() => handleCountryChange("all")}
            >
              Tất cả quốc gia
            </button>
            <button
              className={`filter-btn ${countryFilter === "vietnam" ? "active" : ""}`}
              onClick={() => handleCountryChange("vietnam")}
            >
              Phim Việt
            </button>
            <button
              className={`filter-btn ${countryFilter === "international" ? "active" : ""}`}
              onClick={() => handleCountryChange("international")}
            >
              Quốc tế
            </button>
          </div>

          <div className="genre-filter" aria-label="Lọc theo thể loại">
            <span className="genre-filter-label">Thể loại</span>
            <select
              value={genreFilter}
              onChange={(event) => setGenreFilter(event.target.value)}
            >
              <option value="all">Tất cả thể loại</option>
              {genres.map((genre) => (
                <option key={genre} value={genre}>
                  {genre}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {filteredMovies.length > 0 ? (
        <div className="movies-grid">
          {filteredMovies.map((movie) => (
            <MovieCard key={movie.id || movie._id} movie={movie} />
          ))}
        </div>
      ) : (
        <div className="empty-state">
          <p>Không tìm thấy phim nào phù hợp.</p>
        </div>
      )}
    </div>
  );
};

export default MoviesList;
