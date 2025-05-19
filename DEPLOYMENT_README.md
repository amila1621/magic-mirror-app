# Fashion Insight App - Deployment README

This is a quick reference guide for deploying the Fashion Insight app. For a detailed plan, see the full `DEPLOYMENT.md` document.

## Project Overview

The Fashion Insight app consists of:
- **Backend**: Laravel API (PHP)
- **Frontend**: React Native mobile app (Expo)
- **Database**: MySQL
- **Storage**: AWS S3
- **Authentication**: Laravel Sanctum
- **Payments**: Stripe integration

## Deployment Quick Guide

### Backend Deployment

1. **Create production environment file**:
   ```bash
   cp backend/.env.example backend/.env.production
   # Edit the .env.production with real production values
   ```

2. **Optimize for production**:
   ```bash
   cd backend
   composer install --optimize-autoloader --no-dev
   php artisan key:generate
   php artisan config:cache
   php artisan route:cache
   php artisan view:cache
   ```

3. **Deploy to server (AWS Elastic Beanstalk recommended)**
   - Configure AWS Elastic Beanstalk environment
   - Set up RDS MySQL instance
   - Deploy using EB CLI or GitHub Actions

4. **Run migrations**:
   ```bash
   php artisan migrate --force
   ```

### Frontend Deployment

1. **Configure production API endpoint**:
   ```bash
   cd frontend
   # Create/edit .env.production with API endpoint
   ```

2. **Build with Expo EAS**:
   ```bash
   # Install EAS CLI
   npm install -g eas-cli

   # Login and configure
   eas login
   eas build:configure

   # Build for both platforms
   eas build --platform all --profile production
   ```

3. **Submit to app stores**:
   ```bash
   eas submit --platform ios --profile production
   eas submit --platform android --profile production
   ```

## Configuration Checklist

### Backend Configuration
- [ ] Database credentials
- [ ] S3 storage configuration
- [ ] Stripe API keys
- [ ] CORS settings for app domains
- [ ] Logging configuration
- [ ] Scheduled tasks
- [ ] SSL certificate

### Frontend Configuration
- [ ] Production API endpoint
- [ ] Stripe public key
- [ ] App store configuration
- [ ] App icons and splash screens
- [ ] Version information

## Required Environment Variables

### Backend (`.env.production`)
- `APP_ENV=production`
- `APP_DEBUG=false` 
- `APP_URL=https://api.your-domain.com`
- `DB_*` credentials
- `AWS_*` credentials
- `STRIPE_*` keys
- `SANCTUM_STATEFUL_DOMAINS`

### Frontend (`.env.production`)
- `API_BASE_URL=https://api.your-domain.com/api`
- `STRIPE_PUBLISHABLE_KEY`

## Post-Deployment Verification

1. **API health check**:
   ```bash
   curl https://api.your-domain.com/api/health
   ```

2. **Authentication test**:
   ```bash
   curl -X POST https://api.your-domain.com/api/auth/login \
     -H "Content-Type: application/json" \
     -d '{"email":"test@example.com","password":"password"}'
   ```

3. **Mobile app tests**:
   - Login flow
   - Outfit creation
   - Analysis functionality 
   - Subscription flow

## Support and Resources

- For AWS deployment: [AWS Elastic Beanstalk Documentation](https://docs.aws.amazon.com/elasticbeanstalk/)
- For Expo deployment: [Expo EAS Build Documentation](https://docs.expo.dev/build/introduction/)
- For Laravel deployment: [Laravel Deployment Documentation](https://laravel.com/docs/deployment)

## Contact

For deployment assistance, contact the development team at [dev@example.com](mailto:dev@example.com).