# Fashion Insight App - Deployment README

This is a quick reference guide for deploying the Fashion Insight app. For a detailed plan, see the full `DEPLOYMENT.md` document.

## Project Overview

The Fashion Insight app consists of:
- **Backend**: Laravel API (PHP 8.2+)
- **Frontend**: React Native mobile app (Expo SDK 53)
- **Database**: MySQL/SQLite
- **Storage**: AWS S3
- **Authentication**: Laravel Sanctum
- **Payments**: Laravel Cashier with Stripe
- **Image Processing**: Intervention Image

## Prerequisites

Before deploying, ensure you have:
- PHP 8.2 or higher
- Composer
- Node.js 18+ and npm
- MySQL 8.0+ (or PostgreSQL)
- AWS account with S3 bucket configured
- Stripe account with API keys
- Expo account for mobile app deployment

## Deployment Quick Guide

### Backend Deployment

1. **Clone and setup**:
   ```bash
   git clone <repository-url>
   cd fashion-insight-app/backend
   composer install
   ```

2. **Create production environment file**:
   ```bash
   cp .env.example .env.production
   # Edit the .env.production with real production values
   ```

3. **Generate application key**:
   ```bash
   php artisan key:generate --env=production
   ```

4. **Database setup**:
   ```bash
   # Run migrations
   php artisan migrate --env=production --force
   
   # Seed initial data (optional)
   php artisan db:seed --env=production
   ```

5. **Optimize for production**:
   ```bash
   composer install --optimize-autoloader --no-dev
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   php artisan storage:link
   ```

6. **Deploy to server**:
   - **AWS Elastic Beanstalk** (recommended):
     ```bash
     # Install EB CLI
     pip install awsebcli
     
     # Initialize and deploy
     eb init
     eb create production-env
     eb deploy
     ```
   - **Traditional server**: Upload files via FTP/SFTP
   - **Docker**: Use provided Dockerfile

7. **Configure web server**:
   - Point document root to `public/` directory
   - Configure URL rewriting for Laravel routes
   - Set up SSL certificate

### Frontend Deployment

1. **Setup and install dependencies**:
   ```bash
   cd frontend
   npm install
   ```

2. **Configure environment variables**:
   ```bash
   # Create .env.production file
   cat > .env.production << EOF
   API_BASE_URL=https://api.your-domain.com/api
   STRIPE_PUBLISHABLE_KEY=pk_live_your_stripe_public_key
   EOF
   ```

3. **Build with Expo EAS**:
   ```bash
   # Install EAS CLI globally
   npm install -g eas-cli

   # Login to Expo
   eas login

   # Configure build profiles
   eas build:configure

   # Build for production
   eas build --platform all --profile production
   ```

4. **Alternative: Local builds**:
   ```bash
   # For Android
   npx expo run:android --variant release

   # For iOS (requires Xcode)
   npx expo run:ios --configuration Release
   ```

5. **Submit to app stores**:
   ```bash
   # iOS App Store
   eas submit --platform ios --profile production

   # Google Play Store
   eas submit --platform android --profile production
   ```

6. **Over-the-air updates**:
   ```bash
   # Publish updates without app store review
   eas update --branch production --message "Bug fixes and improvements"
   ```

## Configuration Checklist

### Backend Configuration
- [ ] Database credentials (MySQL/PostgreSQL)
- [ ] AWS S3 storage configuration
- [ ] Stripe API keys (live keys for production)
- [ ] CORS settings for app domains
- [ ] Email configuration (SMTP)
- [ ] Logging configuration
- [ ] Queue configuration (Redis/Database)
- [ ] Session and cache configuration
- [ ] SSL certificate setup
- [ ] File permissions (storage/logs writable)
- [ ] Scheduled tasks (cron jobs)

### Frontend Configuration
- [ ] Production API endpoint URL
- [ ] Stripe publishable key
- [ ] App store configuration
- [ ] App icons and splash screens
- [ ] Version information
- [ ] Push notification setup
- [ ] Analytics configuration
- [ ] Error reporting setup

### Security Configuration
- [ ] Firewall rules
- [ ] Rate limiting
- [ ] SQL injection protection
- [ ] XSS protection
- [ ] CSRF protection
- [ ] API authentication
- [ ] HTTPS enforcement

## Required Environment Variables

### Backend (`.env.production`)
```bash
# Application
APP_NAME="Fashion Insight App"
APP_ENV=production
APP_DEBUG=false
APP_URL=https://api.your-domain.com
APP_KEY=base64:your-generated-key

# Database
DB_CONNECTION=mysql
DB_HOST=your-database-host
DB_PORT=3306
DB_DATABASE=fashion_insight_app
DB_USERNAME=your-db-username
DB_PASSWORD=your-secure-password

# AWS S3
AWS_ACCESS_KEY_ID=your-access-key-id
AWS_SECRET_ACCESS_KEY=your-secret-access-key
AWS_DEFAULT_REGION=us-east-1
AWS_BUCKET=your-s3-bucket-name
AWS_USE_PATH_STYLE_ENDPOINT=false

# Stripe
STRIPE_KEY=sk_live_your_stripe_secret_key
STRIPE_SECRET=sk_live_your_stripe_secret_key

# Laravel Sanctum
SANCTUM_STATEFUL_DOMAINS=your-domain.com,app.your-domain.com

# Session & Cache
SESSION_DRIVER=database
CACHE_DRIVER=redis
QUEUE_CONNECTION=redis

# Redis
REDIS_HOST=your-redis-host
REDIS_PASSWORD=your-redis-password
REDIS_PORT=6379

# Mail
MAIL_MAILER=smtp
MAIL_HOST=your-smtp-host
MAIL_PORT=587
MAIL_USERNAME=your-email@domain.com
MAIL_PASSWORD=your-email-password
MAIL_ENCRYPTION=tls
MAIL_FROM_ADDRESS=noreply@your-domain.com
MAIL_FROM_NAME="${APP_NAME}"
```

### Frontend (`.env.production`)
```bash
API_BASE_URL=https://api.your-domain.com/api
STRIPE_PUBLISHABLE_KEY=pk_live_your_stripe_public_key
```

## Post-Deployment Verification

### 1. API Health Checks
```bash
# Basic health check
curl -I https://api.your-domain.com/api/health

# Check Laravel application
curl https://api.your-domain.com/api/health

# Verify database connection
curl https://api.your-domain.com/api/status
```

### 2. Authentication Testing
```bash
# Test user registration
curl -X POST https://api.your-domain.com/api/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Test User",
    "email": "test@example.com",
    "password": "password123",
    "password_confirmation": "password123"
  }'

# Test login
curl -X POST https://api.your-domain.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "password123"
  }'
```

### 3. API Endpoints Testing
```bash
# Test protected route (replace TOKEN with actual token)
curl -X GET https://api.your-domain.com/api/user/profile \
  -H "Authorization: Bearer TOKEN" \
  -H "Content-Type: application/json"

# Test file upload
curl -X POST https://api.your-domain.com/api/outfits \
  -H "Authorization: Bearer TOKEN" \
  -F "image=@test-image.jpg" \
  -F "description=Test outfit"
```

### 4. Mobile App Testing
- [ ] App launches successfully
- [ ] User registration flow
- [ ] Login/logout functionality
- [ ] Camera permissions
- [ ] Image upload and processing
- [ ] Outfit creation and analysis
- [ ] Subscription/payment flow
- [ ] Push notifications
- [ ] Offline functionality
- [ ] Performance and responsiveness

### 5. Performance Testing
```bash
# Load testing with Apache Bench
ab -n 1000 -c 10 https://api.your-domain.com/api/health

# Database performance
mysql -u username -p -e "SHOW PROCESSLIST;"
```

### 6. Monitoring Setup
- [ ] Application logs monitoring
- [ ] Error tracking (Sentry, Bugsnag)
- [ ] Performance monitoring (New Relic, DataDog)
- [ ] Uptime monitoring
- [ ] Database monitoring
- [ ] Server resource monitoring

## Troubleshooting Common Issues

### Backend Issues
- **500 Internal Server Error**: Check Laravel logs in `storage/logs/`
- **Database connection failed**: Verify database credentials and connectivity
- **File upload errors**: Check storage permissions and disk space
- **CORS errors**: Update CORS configuration in `config/cors.php`
- **Session issues**: Clear cache with `php artisan cache:clear`

### Frontend Issues
- **API connection failed**: Verify API endpoint URL and network connectivity
- **Build failures**: Check Node.js version and dependencies
- **App crashes**: Check device logs and error reporting
- **Authentication issues**: Verify token handling and API responses

### Performance Issues
- **Slow API responses**: Optimize database queries and enable caching
- **High memory usage**: Check for memory leaks and optimize image processing
- **Database slow queries**: Add indexes and optimize queries

## Maintenance Tasks

### Regular Tasks
- **Daily**: Monitor logs and system health
- **Weekly**: Database backup and cleanup
- **Monthly**: Security updates and dependency updates
- **Quarterly**: Performance audit and optimization

### Commands for Maintenance
```bash
# Clear application cache
php artisan cache:clear
php artisan config:clear
php artisan route:clear
php artisan view:clear

# Database maintenance
php artisan migrate --force
php artisan db:seed --class=MaintenanceSeeder

# Queue management
php artisan queue:restart
php artisan queue:work --daemon

# Storage cleanup
php artisan storage:link
find storage/app/public -type f -mtime +30 -delete
```

## Support and Resources

### Documentation
- [Laravel 12 Documentation](https://laravel.com/docs)
- [Expo SDK 53 Documentation](https://docs.expo.dev/)
- [AWS Elastic Beanstalk Documentation](https://docs.aws.amazon.com/elasticbeanstalk/)
- [Stripe Integration Documentation](https://stripe.com/docs)

### Deployment Platforms
- [AWS Elastic Beanstalk](https://aws.amazon.com/elasticbeanstalk/)
- [DigitalOcean App Platform](https://www.digitalocean.com/products/app-platform/)
- [Heroku](https://heroku.com/)
- [Railway](https://railway.app/)

### Mobile App Distribution
- [Apple App Store Connect](https://appstoreconnect.apple.com/)
- [Google Play Console](https://play.google.com/console/)
- [Expo Application Services](https://expo.dev/eas)

## Contact and Support

For deployment assistance or technical support:
- **Email**: dev@your-domain.com
- **Documentation**: [Internal Wiki/Confluence]
- **Issue Tracking**: [GitHub Issues/Jira]
- **Emergency Contact**: [On-call developer phone]

---

*Last updated: July 2025*
*Version: 1.0.0*