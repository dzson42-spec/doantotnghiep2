import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { fetchMovieById, fetchShowtimeSeats, holdShowtimeSeats } from '../lib/api';
import { Armchair, Info } from 'lucide-react';
import ImgWithFallback from '../components/ImgWithFallback';
import './SeatSelection.css';

const SeatSelection = () => {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  
  const date = searchParams.get('date');
  const time = searchParams.get('time');
  const showtimeId = searchParams.get('showtimeId');
  const theaterNameParam = searchParams.get('theaterName') || '';
  const formatParam = searchParams.get('format') || '';

  const [movie, setMovie] = useState(null);
  const [movieLoading, setMovieLoading] = useState(true);
  const [seats, setSeats] = useState([]);
  const [showtimeInfo, setShowtimeInfo] = useState(null);
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [holdError, setHoldError] = useState('');
  const [isHolding, setIsHolding] = useState(false);
  const [timeLeft, setTimeLeft] = useState(300); // 5 minutes (5 * 60)

  useEffect(() => {
    let cancelled = false;
    setMovieLoading(true);
    fetchMovieById(id)
      .then((data) => {
        if (!cancelled) setMovie(data || null);
      })
      .catch(() => {
        if (!cancelled) setMovie(null);
      })
      .finally(() => {
        if (!cancelled) setMovieLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [id]);

  const loadSeatMap = useCallback(() => {
    if (!showtimeId) return;
    fetchShowtimeSeats(showtimeId)
      .then((data) => {
        if (data?.seats) setSeats(data.seats);
        if (data?.showtime) setShowtimeInfo(data.showtime);
      })
      .catch((err) => {
        setHoldError(err.message || 'Không thể tải sơ đồ ghế từ máy chủ');
      });
  }, [showtimeId]);

  useEffect(() => {
    loadSeatMap();
  }, [loadSeatMap]);

  useEffect(() => {
    if (timeLeft <= 0) {
      setHoldError('Hết thời gian giữ ghế. Đang quay lại trang chọn suất...');
      const timeout = setTimeout(() => navigate(`/movie/${id}`), 1500);
      return () => clearTimeout(timeout);
    }
    const timer = setInterval(() => {
      setTimeLeft(prev => prev - 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [timeLeft, navigate, id]);

  if (movieLoading) {
    return <div className="container" style={{ marginTop: '100px' }}>Đang tải thông tin phim...</div>;
  }

  if (!movie || !date || !time || !showtimeId) {
    return <div className="container" style={{ marginTop: '100px' }}>Dữ liệu không hợp lệ. Vui lòng quay lại.</div>;
  }

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  const handleSeatClick = (seat) => {
    if (seat.status === 'booked' || seat.status === 'held') return;
    setHoldError('');

    const isSelected = selectedSeats.some(s => s.id === seat.id);
    
    if (isSelected) {
      setSelectedSeats(selectedSeats.filter(s => s.id !== seat.id));
    } else {
      if (selectedSeats.length >= 8) {
        setHoldError('Bạn chỉ có thể chọn tối đa 8 ghế.');
        return;
      }
      setSelectedSeats([...selectedSeats, seat]);
    }
  };

  const totalPrice = selectedSeats.reduce((sum, seat) => sum + seat.price, 0);

  const formatPrice = (price) => {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(price);
  };

  const handleContinue = async () => {
    if (selectedSeats.length === 0 || isHolding) return;
    setIsHolding(true);
    setHoldError('');
    try {
      const hold = await holdShowtimeSeats({
        showtimeId,
        seatIds: selectedSeats.map((s) => s.id),
      });
      const bookingData = {
        movie,
        date,
        time,
        showtimeId,
        theaterName: showtimeInfo?.theaterName || theaterNameParam || 'CineVite',
        auditoriumName: showtimeInfo?.auditoriumName || '',
        format: showtimeInfo?.format || formatParam || '2D',
        selectedSeats,
        totalPrice,
        holdToken: hold.holdToken,
        expiresAt: hold.expiresAt,
      };
      localStorage.setItem('tempBooking', JSON.stringify(bookingData));
      navigate('/checkout');
    } catch (err) {
      setHoldError(err.message || 'Ghế đã có người giữ hoặc đặt trước');
      loadSeatMap();
    } finally {
      setIsHolding(false);
    }
  };

  return (
    <div className="seat-selection-page">
      <div className="container">
        <div className="seat-layout-grid">
          
          {/* Main Seat Map */}
          <div className="seat-map-container">
            <div className="screen-container">
              <div className="screen"></div>
              <p className="screen-text">MÀN HÌNH</p>
            </div>

            <div className="seats-grid">
              {['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map(row => (
                <div key={row} className="seat-row">
                  <span className="row-label">{row}</span>
                  {seats.filter(s => s.row === row).map(seat => {
                    const isSelected = selectedSeats.some(s => s.id === seat.id);
                    return (
                      <button
                        key={seat.id}
                        className={`seat-btn ${seat.type} ${seat.status === 'held' ? 'booked' : seat.status} ${isSelected ? 'selected' : ''}`}
                        onClick={() => handleSeatClick(seat)}
                        disabled={seat.status === 'booked' || seat.status === 'held'}
                        title={`${seat.id} - ${formatPrice(seat.price)}`}
                      >
                        <Armchair size={seat.type === 'couple' ? 32 : 24} className="seat-icon" />
                        <span className="seat-id">{seat.id}</span>
                      </button>
                    )
                  })}
                  <span className="row-label right">{row}</span>
                </div>
              ))}
            </div>

            <div className="seat-legend">
              <div className="legend-item">
                <div className="seat-demo standard"></div>
                <span>Ghế thường (80k)</span>
              </div>
              <div className="legend-item">
                <div className="seat-demo vip"></div>
                <span>Ghế VIP (120k)</span>
              </div>
              <div className="legend-item">
                <div className="seat-demo couple"></div>
                <span>Ghế Đôi (200k)</span>
              </div>
              <div className="legend-item">
                <div className="seat-demo selected"></div>
                <span>Đang chọn</span>
              </div>
              <div className="legend-item">
                <div className="seat-demo booked"></div>
                <span>Đã đặt</span>
              </div>
            </div>
          </div>

          {/* Booking Summary Sidebar */}
          <div className="booking-summary">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid hsl(var(--color-border))', paddingBottom: '1rem' }}>
              <h2 className="summary-title" style={{ border: 'none', margin: 0, padding: 0 }}>Thông tin đặt vé</h2>
              <div style={{ backgroundColor: 'hsl(var(--color-warning)/0.2)', color: 'hsl(var(--color-warning))', padding: '0.25rem 0.75rem', borderRadius: 'var(--radius-full)', fontWeight: 'bold', fontSize: '0.9rem' }}>
                Thời gian giữ ghế: {formatTime(timeLeft)}
              </div>
            </div>
            
            <div className="summary-movie-info">
              <ImgWithFallback src={movie.poster} alt={movie.title} className="summary-poster" />
              <div>
                <h3 className="summary-movie-title">{movie.title}</h3>
                <p className="summary-text">{movie.genre}</p>
              </div>
            </div>

            <div className="summary-details">
              <div className="summary-row">
                <span className="label">Suất chiếu:</span>
                <span className="value">{time} - {new Date(date).toLocaleDateString('vi-VN')}</span>
              </div>
              <div className="summary-row">
                <span className="label">Ghế đã chọn:</span>
                <span className="value seats-list">
                  {selectedSeats.length > 0 ? selectedSeats.map(s => s.id).join(', ') : 'Chưa chọn ghế'}
                </span>
              </div>
            </div>

            <div className="summary-total">
              <span>Tổng cộng:</span>
              <span className="total-price">{formatPrice(totalPrice)}</span>
            </div>

            {holdError && (
              <div style={{ color: '#ef4444', fontSize: '0.9rem', marginBottom: '0.75rem' }} role="alert">
                {holdError}
              </div>
            )}

            {selectedSeats.length > 0 ? (
              <button className="btn btn-primary btn-full animate-fade-in" onClick={handleContinue}>
                Tiếp tục thanh toán
              </button>
            ) : (
              <div className="warning-box">
                <Info size={16} />
                <span>Vui lòng chọn ít nhất 1 ghế để tiếp tục.</span>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SeatSelection;
